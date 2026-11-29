import asyncio
import hmac
import re
import time
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .config import settings
from verification.engine import VerificationEngine

app = FastAPI(
    title="Semicon.AI API",
    version="2.0.0-alpha",
    description="API gateway for hardware-aware RTL generation and simulation-based RTL verification.",
)


_rate_windows: dict[tuple[str, str], tuple[int, int]] = {}


@app.middleware("http")
async def protect_api(request: Request, call_next):
    if not request.url.path.startswith("/v1/"):
        return await call_next(request)

    token = settings.api_token
    if not token:
        return JSONResponse(
            status_code=503,
            content={"detail": "API authentication is not configured."},
        )

    supplied = request.headers.get("authorization", "")
    expected = f"Bearer {token}"
    if not hmac.compare_digest(supplied, expected):
        return JSONResponse(status_code=401, content={"detail": "Unauthorized"})

    if request.method == "POST":
        client_ip = request.client.host if request.client else "unknown"
        now = int(time.time() // 60)
        key = (client_ip, request.url.path)
        window, count = _rate_windows.get(key, (now, 0))
        if window != now:
            window, count = now, 0
        limit = 10 if request.url.path == "/v1/generate" else 30
        if count >= limit:
            return JSONResponse(
                status_code=429,
                content={"detail": "Request limit reached. Try again in a minute."},
            )
        _rate_windows[key] = (window, count + 1)

    return await call_next(request)


class GenerateRequest(BaseModel):
    specification: str = Field(min_length=5, max_length=12000)
    hdl: Literal["verilog", "vhdl"] = "verilog"
    module_name: str | None = Field(default=None, max_length=128)
    constraints: list[str] = Field(default_factory=list, max_length=30)


class GenerateResponse(BaseModel):
    hdl: str
    code: str
    model: str | None = None
    request_id: str | None = None

class VerifyRequest(BaseModel):
    rtl_code: str = Field(min_length=1, max_length=50000)
    testbench_code: str = Field(min_length=1, max_length=50000)


class VerifyResponse(BaseModel):
    status: str
    compile_output: str
    simulation_output: str

class TestbenchRequest(BaseModel):
    specification: str = Field(min_length=5, max_length=12000)
    rtl_code: str = Field(min_length=10, max_length=50000)
    module_name: str | None = Field(default=None, max_length=128)


class TestbenchResponse(BaseModel):
    testbench_code: str
    module_name: str
    generator: str = "Semicon.AI Deterministic Testbench Generator"

class GenerateAndVerifyRequest(BaseModel):
    specification: str = Field(min_length=5, max_length=12000)
    testbench_code: str = Field(min_length=1, max_length=50000)
    module_name: str | None = Field(default=None, max_length=128)
    constraints: list[str] = Field(default_factory=list, max_length=30)


class GenerateAndVerifyResponse(BaseModel):
    hdl: str
    code: str
    model: str | None = None
    request_id: str | None = None
    verification_status: str
    compile_output: str
    simulation_output: str

@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "semicon-api",
        "model_configured": bool(settings.model_endpoint),
    }


@app.post("/v1/generate", response_model=GenerateResponse)
async def generate(request: GenerateRequest):
    if not settings.model_endpoint:
        raise HTTPException(
            status_code=503,
            detail="Model inference endpoint is not configured. Configure SEMICON_MODEL_ENDPOINT.",
        )

    headers = {}
    if settings.model_api_token:
        headers["Authorization"] = f"Bearer {settings.model_api_token}"

    payload = {
        "specification": request.specification,
        "hdl": request.hdl,
        "module_name": request.module_name,
        "constraints": request.constraints,
    }

    try:
        async with httpx.AsyncClient(timeout=settings.model_timeout_seconds) as client:
            response = await client.post(
                settings.model_endpoint.rstrip("/") + "/v1/generate",
                json=payload,
                headers=headers,
            )
            response.raise_for_status()
            result = response.json()
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="Model inference timed out.") from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Model service returned HTTP {exc.response.status_code}.",
        ) from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Could not reach model inference service.") from exc

    try:
        return GenerateResponse(**result)
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Model service returned an invalid response.") from exc



@app.post("/v1/generate-testbench", response_model=TestbenchResponse)
async def generate_testbench(request: TestbenchRequest):
    # Remove comments before inspecting RTL structure.
    rtl = re.sub(r"//[^\n]*|/\*.*?\*/", "", request.rtl_code, flags=re.DOTALL)

    module_matches = list(re.finditer(
        r"\bmodule\s+([A-Za-z_][A-Za-z0-9_]*)",
        rtl
    ))

    if len(module_matches) != 1:
        raise HTTPException(
            status_code=422,
            detail="Exactly one Verilog module is required."
        )

    module_name = module_matches[0].group(1)

    if request.module_name and request.module_name != module_name:
        raise HTTPException(
            status_code=400,
            detail="Provided module name does not match the RTL module."
        )

    # Configuration 3: 8-bit synchronous-reset parallel-load rotate register.
    shift_match = re.search(
        r"\boutput\s+reg\s*\[\s*7\s*:\s*0\s*\]\s*serial_out\b",
        rtl
    )

    if shift_match:
        shift_patterns = [
            (r"\binput\s+(?:wire\s+)?clk\b", "Missing clk input."),
            (r"\binput\s+(?:wire\s+)?reset\b", "Missing reset input."),
            (r"\binput\s+(?:wire\s+)?load\b", "Missing load input."),
            (r"\binput\s+(?:wire\s+)?\[1:0\]\s*mode_select\b", "Missing 2-bit mode_select input."),
            (r"\binput\s+(?:wire\s+)?\[7:0\]\s*parallel_in\b", "Missing 8-bit parallel_in input."),
            (r"\balways\s*@\s*\(\s*posedge\s+clk\s*\)", "Positive-edge clocked logic was not detected."),
            (r"\bif\s*\(\s*reset\s*\)", "Active-high synchronous reset was not detected."),
            (r"\bserial_out\s*<=\s*parallel_in\s*;", "Parallel-load assignment was not detected."),
            (
                r"\bserial_out\s*<=\s*\{\s*serial_out\s*\[\s*6\s*:\s*0\s*\]\s*,\s*serial_out\s*\[\s*7\s*\]\s*\}\s*;",
                "Left-rotation assignment was not detected."
            ),
        ]

        for pattern, message in shift_patterns:
            if not re.search(pattern, rtl):
                raise HTTPException(status_code=422, detail=message)

        for mode in ("00", "01", "10", "11"):
            if not re.search(r"2'b" + mode + r"\s*:", rtl):
                raise HTTPException(
                    status_code=422,
                    detail=f"Mode-select case {mode} was not detected."
                )

        testbench = f"""module tb_{module_name};

    reg clk;
    reg reset;
    reg load;
    reg [1:0] mode_select;
    reg [7:0] parallel_in;
    wire [7:0] serial_out;

    reg [7:0] expected;
    reg initialized;
    integer errors;
    integer i;

    {module_name} dut (
        .clk(clk),
        .reset(reset),
        .load(load),
        .mode_select(mode_select),
        .parallel_in(parallel_in),
        .serial_out(serial_out)
    );

    always #5 clk = ~clk;

    task apply_cycle;
        input reset_value;
        input load_value;
        input [1:0] mode_value;
        input [7:0] parallel_value;
        begin
            @(negedge clk);
            reset = reset_value;
            load = load_value;
            mode_select = mode_value;
            parallel_in = parallel_value;

            // A synchronous reset must not change the output before a rising edge.
            #1;
            if (initialized && reset_value) begin
                if (serial_out !== expected) begin
                    $display("FAIL: Output changed before synchronous reset clock edge");
                    errors = errors + 1;
                end else begin
                    $display("PASS: Reset is synchronous");
                end
            end

            @(posedge clk);

            if (reset)
                expected = 8'b0;
            else if (load)
                expected = parallel_in;
            else
                expected = {{expected[6:0], expected[7]}};

            #1;
            if (serial_out !== expected) begin
                $display(
                    "FAIL: reset=%b load=%b mode=%b expected=%h got=%h",
                    reset, load, mode_select, expected, serial_out
                );
                errors = errors + 1;
            end else begin
                $display(
                    "PASS: reset=%b load=%b mode=%b output=%h",
                    reset, load, mode_select, serial_out
                );
            end

            initialized = 1;
        end
    endtask

    initial begin
        clk = 0;
        reset = 0;
        load = 0;
        mode_select = 0;
        parallel_in = 0;
        expected = 0;
        initialized = 0;
        errors = 0;
        i = 0;

        // Initialize the DUT using synchronous reset.
        apply_cycle(1, 0, 2'b00, 8'h00);

        // Verify parallel loading and rotation under all four mode values.
        for (i = 0; i < 4; i = i + 1) begin
            apply_cycle(0, 1, i, (8'hA5 ^ i));
            apply_cycle(0, 0, i, 8'h00);
            apply_cycle(0, 0, i, 8'h00);
        end

        // Confirm reset has priority over an asserted load.
        apply_cycle(0, 1, 2'b10, 8'h3C);
        apply_cycle(1, 1, 2'b01, 8'hFF);

        // Confirm normal operation resumes after reset.
        apply_cycle(0, 1, 2'b11, 8'h96);
        apply_cycle(0, 0, 2'b11, 8'h00);

        if (errors == 0)
            $display("ALL TESTS PASSED");
        else
            $display("TESTS FAILED: %0d errors", errors);

        $finish;
    end

endmodule
"""

        return TestbenchResponse(
            testbench_code=testbench,
            module_name=module_name
        )

    counter_match = re.search(
        r"\boutput\s+reg\s*\[\s*(\d+)\s*:\s*0\s*\]\s*count\b",
        rtl
    )

    if not counter_match:
        raise HTTPException(
            status_code=422,
            detail="Supported format requires output reg [N:0] count."
        )

    width = int(counter_match.group(1)) + 1

    if not 1 <= width <= 32:
        raise HTTPException(
            status_code=422,
            detail="Counter width must be between 1 and 32 bits."
        )

    # Configuration 1: active-low asynchronous reset with enable.
    async_reset = re.search(
        r"\balways\s*@\s*\(\s*posedge\s+clk\s+or\s+negedge\s+reset_n\s*\)",
        rtl
    )

    if async_reset:
        async_patterns = [
            (r"\binput\s+(?:wire\s+)?clk\b", "Missing clk input."),
            (r"\binput\s+(?:wire\s+)?reset_n\b", "Missing reset_n input."),
            (r"\binput\s+(?:wire\s+)?enable\b", "Missing enable input."),
            (r"\bif\s*\(\s*!\s*reset_n\s*\)", "Active-low reset logic was not detected."),
            (
                r"\bcount\s*<=\s*(?:\d+\s*'\s*[bB][01_xXzZ]+\s*|\d+\s*'\s*[dD]\s*)?0+\s*;",
                "Reset-to-zero assignment was not detected."
            ),
            (
                r"\belse\s+if\s*\(\s*enable\s*\)",
                "Enable-controlled counting logic was not detected."
            ),
            (
                r"\bcount\s*<=\s*count\s*\+\s*[^;]+;",
                "Counter increment assignment was not detected."
            ),
        ]

        for pattern, message in async_patterns:
            if not re.search(pattern, rtl):
                raise HTTPException(status_code=422, detail=message)

        if width > 8:
            raise HTTPException(
                status_code=422,
                detail="Asynchronous enabled-counter testbench currently supports widths up to 8 bits."
            )

        testbench = f"""module tb_{module_name};

    localparam WIDTH = {width};

    reg clk;
    reg reset_n;
    reg enable;
    wire [WIDTH-1:0] count;

    reg [WIDTH-1:0] expected;
    integer errors;
    integer i;

    {module_name} dut (
        .clk(clk),
        .reset_n(reset_n),
        .enable(enable),
        .count(count)
    );

    always #5 clk = ~clk;

    initial begin
        clk = 0;
        reset_n = 1;
        enable = 0;
        expected = {{WIDTH{{1'b0}}}};
        errors = 0;
        i = 0;

        // Assert reset between clock edges to verify asynchronous behavior.
        #2;
        reset_n = 0;
        #1;
        if (count !== expected) begin
            $display("FAIL: Asynchronous reset assertion");
            errors = errors + 1;
        end else begin
            $display("PASS: Asynchronous reset assertion");
        end

        // Release reset and enable counting.
        @(negedge clk);
        reset_n = 1;
        enable = 1;

        // Check five enabled increments.
        repeat (5) begin
            @(posedge clk);
            expected = expected + 1'b1;
            #1;
            if (count !== expected) begin
                $display("FAIL: Enabled count, expected %0d got %0d", expected, count);
                errors = errors + 1;
            end else begin
                $display("PASS: Enabled count = %0d", count);
            end
        end

        // Check that disabling the counter holds its value.
        @(negedge clk);
        enable = 0;

        repeat (3) begin
            @(posedge clk);
            #1;
            if (count !== expected) begin
                $display("FAIL: Counter changed while disabled");
                errors = errors + 1;
            end else begin
                $display("PASS: Disabled counter hold");
            end
        end

        // Re-enable and check a complete modulo counting period.
        @(negedge clk);
        enable = 1;

        for (i = 0; i < {1 << width}; i = i + 1) begin
            @(posedge clk);
            expected = expected + 1'b1;
            #1;
            if (count !== expected) begin
                $display("FAIL: Expected %0d, got %0d", expected, count);
                errors = errors + 1;
            end
        end

        // Assert asynchronous reset while the counter is running.
        @(negedge clk);
        #2;
        reset_n = 0;
        expected = {{WIDTH{{1'b0}}}};
        #1;
        if (count !== expected) begin
            $display("FAIL: Asynchronous reset during operation");
            errors = errors + 1;
        end else begin
            $display("PASS: Asynchronous reset during operation");
        end

        // Release reset and confirm counting resumes.
        @(negedge clk);
        reset_n = 1;

        @(posedge clk);
        expected = expected + 1'b1;
        #1;
        if (count !== expected) begin
            $display("FAIL: Counting after reset");
            errors = errors + 1;
        end else begin
            $display("PASS: Counting after reset");
        end

        if (errors == 0)
            $display("ALL TESTS PASSED");
        else
            $display("TESTS FAILED: %0d errors", errors);

        $finish;
    end

endmodule
"""

    elif re.search(r"\benable\b", rtl):
        # Active-high synchronous-reset counter with enable.
        header = (
            r"\bmodule\s+" + re.escape(module_name) + r"\s*\(\s*"
            r"input\s+(?:wire\s+)?clk\s*,\s*"
            r"(?:input\s+(?:wire\s+)?)?reset\s*,\s*"
            r"(?:input\s+(?:wire\s+)?)?enable\s*,\s*"
            r"output\s+reg\s*\[\s*\d+\s*:\s*0\s*\]\s*count\s*\)\s*;"
        )
        if not re.search(header, rtl) or not re.search(
            r"\balways\s*@\s*\(\s*posedge\s+clk\s*\)", rtl
        ):
            raise HTTPException(
                status_code=422,
                detail="Unsupported synchronous enabled-counter interface."
            )
        if width > 8:
            raise HTTPException(
                status_code=422,
                detail="Synchronous enabled-counter tests support widths up to 8 bits."
            )

        testbench = f"""`timescale 1ns/1ps
module tb_{module_name};
    localparam WIDTH = {width};
    reg clk = 0;
    reg reset = 1;
    reg enable = 0;
    wire [WIDTH-1:0] count;
    integer i;
    integer errors = 0;

    {module_name} dut (
        .clk(clk), .reset(reset), .enable(enable), .count(count)
    );
    always #5 clk = ~clk;

    task check_cycle;
        input [WIDTH-1:0] expected;
        begin
            @(posedge clk);
            #1;
            if (count !== expected) begin
                $display("FAIL: expected %0d got %0d", expected, count);
                errors = errors + 1;
            end
        end
    endtask

    initial begin
        check_cycle(0);
        @(negedge clk);
        reset = 0;
        enable = 1;
        for (i = 1; i <= {1 << width}; i = i + 1)
            check_cycle(i);
        $display("Complete modulo period exercised");

        check_cycle(1);
        @(negedge clk);
        enable = 0;
        repeat (3) check_cycle(1);

        @(negedge clk);
        reset = 1;
        enable = 1;
        #1;
        if (count !== 1) begin
            $display("FAIL: reset changed count before clock edge");
            errors = errors + 1;
        end
        check_cycle(0);
        check_cycle(0);
        @(negedge clk);
        reset = 0;
        check_cycle(1);

        if (errors == 0)
            $display("ALL TESTS PASSED");
        else
            $fatal(1, "TESTS FAILED: %0d errors", errors);
        $finish;
    end
endmodule
"""

    else:
        # Configuration 2: active-high synchronous reset without enable.
        sync_patterns = [
            (r"\binput\s+(?:wire\s+)?clk\b", "Missing clk input."),
            (r"\binput\s+(?:wire\s+)?reset\b", "Missing reset input."),
            (
                r"\balways\s*@\s*\(\s*posedge\s+clk\s*\)",
                "Positive-edge clocked logic was not detected."
            ),
            (
                r"\bif\s*\(\s*reset\s*\)",
                "Active-high synchronous reset logic was not detected."
            ),
            (
                r"\bcount\s*<=\s*(?:\d+\s*'\s*[bB][01_xXzZ]+\s*|\d+\s*'\s*[dD]\s*)?0+\s*;",
                "Reset-to-zero assignment was not detected."
            ),
            (
                r"\bcount\s*<=\s*count\s*\+\s*[^;]+;",
                "Counter increment assignment was not detected."
            ),
        ]

        for pattern, message in sync_patterns:
            if not re.search(pattern, rtl):
                raise HTTPException(status_code=422, detail=message)

        if width <= 8:
            overflow_test = f"""
        // Exhaustively test one complete counter period.
        period_errors = 0;
        for (i = 0; i < {1 << width}; i = i + 1) begin
            @(posedge clk);
            expected = expected + 1'b1;
            #1;
            if (count !== expected) begin
                $display("FAIL: Expected %0d, got %0d", expected, count);
                errors = errors + 1;
                period_errors = period_errors + 1;
            end
        end

        if (period_errors == 0)
            $display("PASS: Complete counting period checked");
        else
            $display("FAIL: Complete counting period had %0d errors", period_errors);
"""
        else:
            overflow_test = """
        // Directly preload the DUT register to test overflow.
        @(negedge clk);
        dut.count = {WIDTH{1'b1}};
        expected = {WIDTH{1'b1}};

        @(posedge clk);
        expected = {WIDTH{1'b0}};
        #1;
        if (count !== expected) begin
            $display("FAIL: Overflow check");
            errors = errors + 1;
        end else begin
            $display("PASS: Overflow check");
        end
"""

        testbench = f"""module tb_{module_name};

    localparam WIDTH = {width};

    reg clk;
    reg reset;
    wire [WIDTH-1:0] count;

    reg [WIDTH-1:0] expected;
    integer errors;
    integer period_errors;
    integer i;

    {module_name} dut (
        .clk(clk),
        .reset(reset),
        .count(count)
    );

    always #5 clk = ~clk;

    initial begin
        clk = 0;
        reset = 1;
        expected = {{WIDTH{{1'b0}}}};
        errors = 0;
        period_errors = 0;
        i = 0;

        // Check synchronous reset.
        @(posedge clk);
        #1;
        if (count !== expected) begin
            $display("FAIL: Initial reset");
            errors = errors + 1;
        end else begin
            $display("PASS: Initial reset");
        end

        @(negedge clk);
        reset = 0;

        // Check five normal increments.
        repeat (5) begin
            @(posedge clk);
            expected = expected + 1'b1;
            #1;
            if (count !== expected) begin
                $display("FAIL: Expected %0d, got %0d", expected, count);
                errors = errors + 1;
            end else begin
                $display("PASS: Count = %0d", count);
            end
        end

        {overflow_test}

        // Check reset while the counter is running.
        @(negedge clk);
        reset = 1;
        expected = {{WIDTH{{1'b0}}}};

        @(posedge clk);
        #1;
        if (count !== expected) begin
            $display("FAIL: Reset during operation");
            errors = errors + 1;
        end else begin
            $display("PASS: Reset during operation");
        end

        // Check counting resumes after reset.
        @(negedge clk);
        reset = 0;

        @(posedge clk);
        expected = expected + 1'b1;
        #1;
        if (count !== expected) begin
            $display("FAIL: Counting after reset");
            errors = errors + 1;
        end else begin
            $display("PASS: Counting after reset");
        end

        if (errors == 0)
            $display("ALL TESTS PASSED");
        else
            $display("TESTS FAILED: %0d errors", errors);

        $finish;
    end

endmodule
"""

    return TestbenchResponse(
        testbench_code=testbench,
        module_name=module_name
    )


@app.post("/v1/verify", response_model=VerifyResponse)
async def verify(request: VerifyRequest):
    if settings.environment == "production":
        raise HTTPException(
            status_code=503,
            detail="Local HDL execution is disabled in production. Use an isolated verification worker.",
        )
    try:
        engine = VerificationEngine(timeout_seconds=30)
        result = await asyncio.to_thread(
            engine.verify_code,
            request.rtl_code,
            request.testbench_code,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail="Verification engine encountered an unexpected error.",
        ) from exc

    return VerifyResponse(**result)

@app.post(
    "/v1/generate-and-verify",
    response_model=GenerateAndVerifyResponse,
)
async def generate_and_verify(request: GenerateAndVerifyRequest):
    generated = await generate(
        GenerateRequest(
            specification=request.specification,
            hdl="verilog",
            module_name=request.module_name,
            constraints=request.constraints,
        )
    )

    verification = await verify(
        VerifyRequest(
            rtl_code=generated.code,
            testbench_code=request.testbench_code,
        )
    )

    return GenerateAndVerifyResponse(
        hdl=generated.hdl,
        code=generated.code,
        model=generated.model,
        request_id=generated.request_id,
        verification_status=verification.status,
        compile_output=verification.compile_output,
        simulation_output=verification.simulation_output,
    )

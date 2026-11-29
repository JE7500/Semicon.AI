module tb_counter_4bit;

    localparam WIDTH = 4;

    reg clk;
    reg reset_n;
    reg enable;
    wire [WIDTH-1:0] count;

    reg [WIDTH-1:0] expected;
    integer errors;
    integer i;

    counter_4bit dut (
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
        expected = {WIDTH{1'b0}};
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

        for (i = 0; i < 16; i = i + 1) begin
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
        expected = {WIDTH{1'b0}};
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

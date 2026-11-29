module tb_counter_8bit_sync;

    localparam WIDTH = 8;

    reg clk;
    reg reset;
    wire [WIDTH-1:0] count;

    reg [WIDTH-1:0] expected;
    integer errors;
    integer i;

    counter_8bit_sync dut (
        .clk(clk),
        .reset(reset),
        .count(count)
    );

    always #5 clk = ~clk;

    initial begin
        clk = 0;
        reset = 1;
        expected = {WIDTH{1'b0}};
        errors = 0;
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


        // Exhaustively test one complete counter period.
        for (i = 0; i < 256; i = i + 1) begin
            @(posedge clk);
            expected = expected + 1'b1;
            #1;
            if (count !== expected) begin
                $display("FAIL: Expected %0d, got %0d", expected, count);
                errors = errors + 1;
            end
        end
        $display("PASS: Complete counting period checked");


        // Check reset while the counter is running.
        @(negedge clk);
        reset = 1;
        expected = {WIDTH{1'b0}};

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

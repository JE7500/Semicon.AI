module tb_shift_reg_8bit_sync_reset_load_serial_out_parallel_in_mode_select;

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

    shift_reg_8bit_sync_reset_load_serial_out_parallel_in_mode_select dut (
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
                expected = {expected[6:0], expected[7]};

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

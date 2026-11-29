`timescale 1ns / 1ps

module shift_reg_8bit_tb;

    reg clk;
    reg reset;
    reg load;
    reg [1:0] mode_select;
    reg [7:0] parallel_in;

    wire [7:0] serial_out;

    shift_reg_8bit_sync_reset_load_serial_out_parallel_in_mode_select DUT (
        .clk(clk),
        .reset(reset),
        .load(load),
        .mode_select(mode_select),
        .parallel_in(parallel_in),
        .serial_out(serial_out)
    );

    always #5 clk = ~clk;

    initial begin
        clk = 0;
        reset = 0;
        load = 0;
        mode_select = 2'b00;
        parallel_in = 0;

        // Reset
        @(negedge clk);
        reset = 1;
        @(posedge clk);
        #1;

        if (serial_out !== 8'b0)
            $display("FAIL: Reset");
        else
            $display("PASS: Reset");

        @(negedge clk);
        reset = 0;

        // Load a non-symmetric pattern
        load = 1;
        parallel_in = 8'b10000001;
        @(posedge clk);
        #1;

        if (serial_out !== 8'b10000001)
            $display("FAIL: Parallel load");
        else
            $display("PASS: Parallel load");

        // Test hold independently
        @(negedge clk);
        load = 0;
        mode_select = 2'b00;

        @(posedge clk);
        #1;

        if (serial_out !== 8'b10000001)
            $display("FAIL: Hold");
        else
            $display("PASS: Hold");

        // Reload before testing right shift
        @(negedge clk);
        load = 1;
        parallel_in = 8'b10000001;

        @(posedge clk);
        #1;

        @(negedge clk);
        load = 0;
        mode_select = 2'b01;

        // Right shift, zero-fill assumption
        @(posedge clk);
        #1;

        if (serial_out !== 8'b01000000)
            $display("FAIL: Right shift");
        else
            $display("PASS: Right shift");

        // Reload before testing left shift
        @(negedge clk);
        load = 1;
        parallel_in = 8'b10000001;

        @(posedge clk);
        #1;

        @(negedge clk);
        load = 0;
        mode_select = 2'b10;

        // Left shift, zero-fill assumption
        @(posedge clk);
        #1;

        if (serial_out !== 8'b00000010)
            $display("FAIL: Left shift");
        else
            $display("PASS: Left shift");

        $display("Testbench completed.");
        $finish;
    end

endmodule
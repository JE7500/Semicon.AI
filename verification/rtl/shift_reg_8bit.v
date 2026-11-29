
`timescale 1ns / 1ps

module shift_reg_8bit_sync_reset_load_serial_out_parallel_in_mode_select
(
    input wire clk,
    input wire reset,
    input wire load,
    input wire [1:0] mode_select,
    input wire [7:0] parallel_in,
    output reg [7:0] serial_out
);

    always @(posedge clk)
    begin
        if (reset)
        begin
            serial_out <= 8'b0;
        end
        else
        begin
            case (mode_select)
                2'b00:
                begin
                    if (load)
                    begin
                        serial_out <= parallel_in;
                    end
                    else
                    begin
                        serial_out <= {serial_out[6:0], serial_out[7]};
                    end
                end
                2'b01:
                begin
                    if (load)
                    begin
                        serial_out <= parallel_in;
                    end
                    else
                    begin
                        serial_out <= {serial_out[6:0], serial_out[7]};
                    end
                end
                2'b10:
                begin
                    if (load)
                    begin
                        serial_out <= parallel_in;
                    end
                    else
                    begin
                        serial_out <= {serial_out[6:0], serial_out[7]};
                    end
                end
                2'b11:
                begin
                    if (load)
                    begin
                        serial_out <= parallel_in;
                    end
                    else
                    begin
                        serial_out <= {serial_out[6:0], serial_out[7]};
                    end
                end
                default:
                begin
                    serial_out <= 8'b0;
                end
            endcase
        end
    end

endmodule
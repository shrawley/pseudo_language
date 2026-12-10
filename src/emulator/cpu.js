app.service('cpu', ['opcodes', 'memory', function(opcodes, memory) {
    // Output is written to the memory above the stack pointer: cells (sp + 1) .. end of memory.
    var OUTPUT_START_SP = 231;

    var cpu = {
        step: function() {
            var self = this;

            if (self.fault === true) {
                throw "FAULT. Reset to continue.";
            }

            // Wrap a result into 0..255 and update the flags.
            // Overflow (carry): the true result did not fit in 0..255. Zero: the stored result is 0.
            var checkOperation = function(value) {
                self.carry = value > 255 || value < 0;
                value = ((value % 256) + 256) % 256;
                self.zero = value === 0;

                return value;
            };

            var jump = function(newIP) {
                if (newIP < 0 || newIP >= memory.data.length) {
                    throw "IP outside memory";
                }
                self.ip = newIP;
            };

            // Read the operand byte that follows the current position of the instruction pointer.
            var nextByte = function() {
                return memory.load(++self.ip);
            };

            var clearOutput = function() {
                var start = self.sp + 1;
                memory.clear(start, memory.data.length - start);
                return start;
            };

            try {
                if (self.ip < 0 || self.ip >= memory.data.length) {
                    throw "Instruction pointer is outside of memory";
                }

                var dest, src, pointer, value, outputStart, length;
                var instr = memory.load(self.ip);
                switch(instr) {
                    case opcodes.NONE:
                        return false; // Halt
                    case opcodes.CP_NUMBER_TO_ADDRESS:        // CP [dest], number
                        dest = nextByte();
                        memory.store(dest, nextByte());
                        self.ip++;
                        break;
                    case opcodes.CP_ADDRESS_TO_ADDRESS:       // CP [dest], [src]
                        dest = nextByte();
                        memory.store(dest, memory.load(nextByte()));
                        self.ip++;
                        break;
                    case opcodes.CTP_ADDRESS_TO_ADDRESS:      // CTP [pointer], [src]
                        pointer = memory.load(nextByte());
                        memory.store(pointer, memory.load(nextByte()));
                        self.ip++;
                        break;
                    case opcodes.CTP_NUMBER_TO_ADDRESS:       // CTP [pointer], number
                        pointer = memory.load(nextByte());
                        memory.store(pointer, nextByte());
                        self.ip++;
                        break;
                    case opcodes.CFP_ADDRESS_TO_ADDRESS:      // CFP [dest], [pointer]
                        dest = nextByte();
                        pointer = memory.load(nextByte());
                        memory.store(dest, memory.load(pointer));
                        self.ip++;
                        break;
                    case opcodes.ADD_NUMBER_TO_ADDRESS:       // ADD [dest], number
                        dest = nextByte();
                        memory.store(dest, checkOperation(memory.load(dest) + nextByte()));
                        self.ip++;
                        break;
                    case opcodes.ADD_ADDRESS_TO_ADDRESS:      // ADD [dest], [src]
                        dest = nextByte();
                        src = nextByte();
                        memory.store(dest, checkOperation(memory.load(dest) + memory.load(src)));
                        self.ip++;
                        break;
                    case opcodes.SUB_NUMBER_FROM_ADDRESS:     // SUB [dest], number
                        dest = nextByte();
                        memory.store(dest, checkOperation(memory.load(dest) - nextByte()));
                        self.ip++;
                        break;
                    case opcodes.SUB_ADDRESS_FROM_ADDRESS:    // SUB [dest], [src]
                        dest = nextByte();
                        src = nextByte();
                        memory.store(dest, checkOperation(memory.load(dest) - memory.load(src)));
                        self.ip++;
                        break;
                    case opcodes.INC_ADDRESS:                 // INC [dest]
                        dest = nextByte();
                        memory.store(dest, checkOperation(memory.load(dest) + 1));
                        self.ip++;
                        break;
                    case opcodes.DEC_ADDRESS:                 // DEC [dest]
                        dest = nextByte();
                        memory.store(dest, checkOperation(memory.load(dest) - 1));
                        self.ip++;
                        break;
                    case opcodes.CMP_ADDRESS_WITH_ADDRESS:    // CMP [a], [b]
                        dest = nextByte();
                        src = nextByte();
                        checkOperation(memory.load(dest) - memory.load(src));
                        self.ip++;
                        break;
                    case opcodes.CMP_NUMBER_WITH_ADDRESS:     // CMP [a], number
                        dest = nextByte();
                        checkOperation(memory.load(dest) - nextByte());
                        self.ip++;
                        break;
                    case opcodes.JP_ADDRESS:
                        jump(nextByte());
                        break;
                    case opcodes.JC_ADDRESS:                  // JO in the assembler
                        value = nextByte();
                        if (self.carry) {
                            jump(value);
                        } else {
                            self.ip++;
                        }
                        break;
                    case opcodes.JZ_ADDRESS:
                        value = nextByte();
                        if (self.zero) {
                            jump(value);
                        } else {
                            self.ip++;
                        }
                        break;
                    case opcodes.PRINT_DECIMAL:               // PRND [src]
                        value = memory.load(nextByte());
                        outputStart = clearOutput();
                        memory.copyString(outputStart, value.toString());
                        self.ip++;
                        break;
                    case opcodes.PRINT_STRING:                // PRNS [src]: zero-terminated string
                        src = nextByte();
                        outputStart = clearOutput();
                        length = 0;
                        while (length < memory.data.length - outputStart && memory.load(src + length) > 0) {
                            length++;
                        }
                        memory.copy(outputStart, src, length);
                        self.ip++;
                        break;
                    default:
                        throw "Invalid op code: " + instr;
                }

                return true;
            } catch(e) {
                self.fault = true;
                throw e;
            }
        },
        reset: function() {
            var self = this;

            self.sp = OUTPUT_START_SP;
            self.ip = 0;
            self.zero = false;
            self.carry = false;
            self.fault = false;
        }
    };

    cpu.reset();
    return cpu;
}]);

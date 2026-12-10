app.service('memory', [function () {
    var memory = {
        data: Array(256),
        lastAccess: -1,

        // Throw unless cells address .. address + count - 1 are all inside memory.
        checkRange: function (address, count) {
            if (address < 0 || address >= this.data.length || address + count > this.data.length) {
                throw "Memory access violation at " + address;
            }
        },
        load: function (address) {
            this.checkRange(address, 1);
            this.lastAccess = address;
            return this.data[address];
        },
        store: function (address, value) {
            this.checkRange(address, 1);
            this.lastAccess = address;
            this.data[address] = value;
        },
        clear: function (addressTo, count) {
            this.checkRange(addressTo, count);
            for (var i = 0; i < count; i++) {
                this.data[addressTo + i] = 0;
            }
            this.lastAccess = addressTo + count;
        },
        // Copy count cells; source and destination may overlap.
        copy: function (addressTo, addressFrom, count) {
            var i;
            this.checkRange(addressTo, count);
            this.checkRange(addressFrom, count);
            if (addressTo > addressFrom) {
                for (i = count - 1; i >= 0; i--) {
                    this.data[addressTo + i] = this.data[addressFrom + i];
                }
            } else {
                for (i = 0; i < count; i++) {
                    this.data[addressTo + i] = this.data[addressFrom + i];
                }
            }
            this.lastAccess = addressTo + count;
        },
        // Store each character of str as its character code.
        copyString: function (addressTo, str) {
            this.checkRange(addressTo, str.length);
            for (var i = 0; i < str.length; i++) {
                this.data[addressTo + i] = str.charCodeAt(i);
            }
            this.lastAccess = addressTo + str.length;
        },
        reset: function () {
            this.lastAccess = -1;
            for (var i = 0, l = this.data.length; i < l; i++) {
                this.data[i] = 0;
            }
        }
    };

    memory.reset();
    return memory;
}]);

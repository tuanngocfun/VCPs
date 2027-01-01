local flag = assert(io.read(1)):byte()
assert(flag == 0 or flag == 1)
local count = flag == 0 and 2048 or 1048576
local links = {}
for start = 0, count - 1, 2048 do
    local block = assert(io.read(3 * 2048))
    assert(#block == 3 * 2048)
    for j = 0, 2047 do
        local low, middle, high = block:byte(3*j + 1, 3*j + 3)
        local value = low + 256 * middle + 65536 * high
        assert(value < count)
        links[start + j] = value
    end
end
assert(io.read(1) == nil)

local node, total = 0, 0
for step = 0, 4194303 do
    node = links[node]
    total = total + node * (1 + step % 256)
end
assert(io.write(total, "\n"))
assert(io.flush())

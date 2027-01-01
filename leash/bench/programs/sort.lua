local n = 262144
local wire = io.read(2 * n)
if not wire or #wire ~= 2 * n or io.read(1) then os.exit(2) end
local keys, scratch = {}, {}
local byte = string.byte
for i = 1, n do
    local low, high = byte(wire, 2 * i - 1, 2 * i)
    keys[i] = low + 256 * high
end

local width = 1
while width < n do
    for start = 1, n, 2 * width do
        local mid, stop = start + width, start + 2 * width
        local left, right = start, mid
        for dest = start, stop - 1 do
            if right == stop or (left < mid and keys[left] <= keys[right]) then
                scratch[dest] = keys[left]
                left = left + 1
            else
                scratch[dest] = keys[right]
                right = right + 1
            end
        end
    end
    table.move(scratch, 1, n, 1, keys)
    width = width * 2
end

local char, block = string.char, {}
for start = 1, n, 4096 do
    for j = 1, 4096 do
        local key = keys[start + j - 1]
        block[j] = char(key % 256, key // 256)
    end
    assert(io.write(table.concat(block)))
end
assert(io.flush())

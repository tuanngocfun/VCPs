local n, stride = 256, 258
local a, b = {}, {}
for i = 1, stride * stride do a[i], b[i] = 0, 0 end

for y = 1, n do
    local row = assert(io.read(n))
    assert(#row == n)
    for x = 1, n do a[1 + y * stride + x] = row:byte(x) end
end
assert(io.read(1) == nil)

local function sweep(src, dst)
    for y = 1, n do
        local start = 1 + y * stride
        for x = 1, n do
            local i = start + x
            dst[i] = (src[i] + src[i-1] + src[i+1] + src[i-stride] + src[i+stride]) // 5
        end
    end
end

for _ = 1, 32 do
    sweep(a, b)
    sweep(b, a)
end
local row = {}
for y = 1, n do
    for x = 1, n do row[x] = string.char(a[1 + y * stride + x]) end
    assert(io.write(table.concat(row)))
end
assert(io.flush())

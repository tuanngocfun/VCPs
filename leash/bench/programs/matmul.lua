local n = 256
local function matrix(read)
    local m = {}
    for i = 1, n do
        local row = {}
        if read then
            local bytes = assert(io.read(n))
            assert(#bytes == n)
            for j = 1, n do row[j] = bytes:byte(j) end
        else
            for j = 1, n do row[j] = 0 end
        end
        m[i] = row
    end
    return m
end

local a = matrix(true)
local b = matrix(true)
assert(io.read(1) == nil)
local product = matrix(false)
for i = 1, n do
    local row = product[i]
    for k = 1, n do
        local scale, rhs = a[i][k], b[k]
        for j = 1, n do row[j] = row[j] + scale * rhs[j] end
    end
end
for i = 1, n do
    local out = {}
    for j = 1, n do out[j] = string.pack("<I3", product[i][j]) end
    assert(io.write(table.concat(out)))
end
assert(io.flush())

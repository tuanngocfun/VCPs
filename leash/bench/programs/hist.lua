local bins = {}
for i = 0, 255 do bins[i] = 0 end
local byte = string.byte
while true do
    local block, err = io.read(65536)
    if not block then
        assert(not err, err)
        break
    end
    for i = 1, #block do
        local c = byte(block, i)
        bins[c] = bins[c] + 1
    end
end
for i = 0, 255 do assert(io.write(bins[i], "\n")) end
assert(io.flush())

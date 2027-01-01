local byte, char = string.byte, string.char
local packets, used = {}, 0
local value, count = 0, 0
while true do
    local block, err = io.read(65536)
    if not block then
        assert(not err, err)
        break
    end
    for i = 1, #block do
        local c = byte(block, i)
        if c ~= value or count == 255 then
            if count > 0 then
                used = used + 1
                packets[used] = char(count, value)
                if used == 4096 then
                    assert(io.write(table.concat(packets)))
                    used = 0
                end
            end
            value, count = c, 0
        end
        count = count + 1
    end
end
if used > 0 then assert(io.write(table.concat(packets, "", 1, used))) end
if count > 0 then assert(io.write(char(count, value))) end
assert(io.flush())

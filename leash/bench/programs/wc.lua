-- Treat input as bytes even if a chunk ends in the middle of a UTF-8 character.
local byte = string.byte
local lines, words, bytes = 0, 0, 0
local in_word = false
while true do
    local block, err = io.read(65536)
    if not block then
        assert(not err, err)
        break
    end
    for i = 1, #block do
        local c = byte(block, i)
        local space = c == 32 or (c >= 9 and c <= 13)
        if c == 10 then lines = lines + 1 end
        if not in_word and not space then words = words + 1 end
        in_word = not space
    end
    bytes = bytes + #block
end
assert(io.write(lines, "\n", words, "\n", bytes, "\n"))
assert(io.flush())

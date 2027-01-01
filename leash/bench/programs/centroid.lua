-- One 28x28 centroid per digit. Keep digit keys zero-based and pixels one-based.
local pixels = 784
local centers, counts = {}, {}
for digit = 0, 9 do
    local center = {}
    for p = 1, pixels do center[p] = 0 end
    centers[digit], counts[digit] = center, 0
end

local function read_image(code)
    local bytes = io.read(pixels)
    if not bytes or #bytes ~= pixels then os.exit(code) end
    return {string.byte(bytes, 1, pixels)}
end

for _ = 1, 60000 do
    local label = io.read(1)
    if not label then os.exit(10) end
    local digit = string.byte(label)
    if digit > 9 then os.exit(10) end
    local image = read_image(11)
    local center = centers[digit]
    counts[digit] = counts[digit] + 1
    for p = 1, pixels do center[p] = center[p] + image[p] end
end

for digit = 0, 9 do
    local n, center = counts[digit], centers[digit]
    if n == 0 then os.exit(12) end
    for p = 1, pixels do
        center[p] = (center[p] + n // 2) // n
    end
end
for digit = 0, 9 do
    if not io.write(string.char(table.unpack(centers[digit]))) then os.exit(15) end
end

for _ = 1, 10000 do
    local image = read_image(13)
    local winner, minimum = 0, pixels * 255 * 255 + 1
    for digit = 0, 9 do
        local center = centers[digit]
        local distance = 0
        for p = 1, pixels do
            local delta = image[p] - center[p]
            distance = distance + delta * delta
        end
        if distance < minimum then winner, minimum = digit, distance end
    end
    if not io.write(string.char(winner)) then os.exit(15) end
end
local extra, err = io.read(1)
if extra or err then os.exit(14) end
if not io.flush() then os.exit(15) end

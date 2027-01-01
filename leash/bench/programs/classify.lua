-- Sixteen templates per digit. Visit rows 13,14,12,15,...,0,27.
local pixels = 784
local function read_image(code)
    local bytes = io.read(pixels)
    if not bytes or #bytes ~= pixels then os.exit(code) end
    return {string.byte(bytes, 1, pixels)}
end

local function candidate_distance(image, center, minimum)
    local distance = 0
    for row = 0, 27 do
        local first = (13 + (row % 2) * row - row // 2) * 28
        for col = 1, 28 do
            local delta = image[first + col] - center[first + col]
            distance = distance + delta * delta
        end
        if distance >= minimum then return distance end
    end
    return distance
end

local centers = {}
for id = 0, 159 do centers[id] = read_image(11) end
for _ = 1, 1000 do
    local image = read_image(13)
    local winner, minimum = 0, pixels * 255 * 255 + 1
    for id = 0, 159 do
        local distance = candidate_distance(image, centers[id], minimum)
        if distance < minimum then winner, minimum = id, distance end
    end
    if not io.write(string.char(winner // 16)) then os.exit(15) end
end
local extra, err = io.read(1)
if extra or err then os.exit(14) end
if not io.flush() then os.exit(15) end

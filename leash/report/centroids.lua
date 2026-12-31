-- Render each row of the archived model as a PDF grayscale image.
local count = 0
for row in io.lines("evidence/native/mnist/mnist_centroids.csv") do
  local pixels = {}
  for n in row:gmatch("%d+") do
    assert(tonumber(n) <= 255)
    pixels[#pixels + 1] = string.format("%02X", tonumber(n))
  end
  assert(#pixels == 784)
  if count > 0 then tex.sprint([[\hfil]]) end
  tex.sprint([[\hbox to 42bp{\pdfextension literal {q 42 0 0 42 0 0 cm BI /W 28 /H 28 /CS /G /BPC 8 /F /AHx ID ]])
  tex.sprint(table.concat(pixels))
  tex.sprint([[> EI Q}\hss}]])
  count = count + 1
end
assert(count == 10)

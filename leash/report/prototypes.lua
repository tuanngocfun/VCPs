-- The first 160 * 784 bytes of the archived K=16 stdout are the model.
local stream = assert(io.open("evidence/scale/models/k16.u8", "rb"))
assert(stream:seek("end") == 160 * 784 + 10000)
assert(stream:seek("set", 5 * 16 * 784))
for slot = 1, 16 do
  local data = assert(stream:read(784))
  assert(#data == 784)
  local hex = data:gsub(".", function(c) return string.format("%02X", c:byte()) end)
  if slot > 1 then tex.sprint([[\hfil]]) end
  tex.sprint([[\hbox to 27bp{\pdfextension literal {q 27 0 0 27 0 0 cm BI /W 28 /H 28 /CS /G /BPC 8 /F /AHx ID ]])
  tex.sprint(hex)
  tex.sprint([[> EI Q}\hss}]])
end
stream:close()

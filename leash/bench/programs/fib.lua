local function fib(n)
    if n < 2 then return n end
    return fib(n - 1) + fib(n - 2)
end

local data = io.read(2)
if not data or #data ~= 1 or data:byte() > 35 then os.exit(2) end
io.write(fib(data:byte()), "\n")

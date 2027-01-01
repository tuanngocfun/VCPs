use std::io::{self, BufWriter, Read, Write};

fn main() -> io::Result<()> {
    let mut input = io::stdin().lock();
    let mut output = BufWriter::with_capacity(131072, io::stdout().lock());
    let mut block = [0u8; 65536];
    let (mut value, mut count) = (0u8, 0i64);
    loop {
        let n = input.read(&mut block)?;
        if n == 0 {
            break;
        }
        for &c in &block[..n] {
            if c != value || count == 255 {
                if count > 0 {
                    output.write_all(&[count as u8, value])?;
                }
                value = c;
                count = 0;
            }
            count += 1;
        }
    }
    if count > 0 {
        output.write_all(&[count as u8, value])?;
    }
    output.flush()
}

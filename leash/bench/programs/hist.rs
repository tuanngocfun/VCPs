use std::io::{self, BufWriter, Read, Write};

fn main() -> io::Result<()> {
    let mut input = io::stdin().lock();
    let mut block = [0u8; 65536];
    let mut bins = [0i64; 256];
    loop {
        let n = input.read(&mut block)?;
        if n == 0 {
            break;
        }
        for &c in &block[..n] {
            bins[c as usize] += 1;
        }
    }
    let mut output = BufWriter::new(io::stdout().lock());
    for count in bins {
        writeln!(output, "{count}")?;
    }
    output.flush()
}

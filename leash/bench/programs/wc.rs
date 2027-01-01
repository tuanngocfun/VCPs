use std::io::{self, Read, Write};

fn main() -> io::Result<()> {
    let mut input = io::stdin().lock();
    let mut block = [0u8; 65536];
    let (mut lines, mut words, mut bytes) = (0i64, 0i64, 0i64);
    let mut in_word = false;
    loop {
        let n = input.read(&mut block)?;
        if n == 0 {
            break;
        }
        for &c in &block[..n] {
            // The Leash rule includes vertical tab (11).
            let space = c == 32 || (9..=13).contains(&c);
            lines += (c == 10) as i64;
            words += (!in_word && !space) as i64;
            in_word = !space;
        }
        bytes += n as i64;
    }
    let mut output = io::stdout().lock();
    writeln!(output, "{lines}\n{words}\n{bytes}")?;
    output.flush()
}

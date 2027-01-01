use std::io::{self, Read, Write};

const N: usize = 256;

fn load(input: &mut impl Read) -> io::Result<Vec<[i64; N]>> {
    let mut matrix = vec![[0; N]; N];
    let mut bytes = [0; N];
    for row in &mut matrix {
        input.read_exact(&mut bytes)?;
        for (cell, value) in row.iter_mut().zip(bytes) {
            *cell = i64::from(value);
        }
    }
    Ok(matrix)
}

fn main() -> io::Result<()> {
    let mut input = io::stdin().lock();
    let a = load(&mut input)?;
    let b = load(&mut input)?;
    if input.read(&mut [0])? != 0 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut product = vec![[0_i64; N]; N];
    for i in 0..N {
        for k in 0..N {
            let scale = a[i][k];
            for j in 0..N {
                product[i][j] += scale * b[k][j];
            }
        }
    }
    let mut output = io::BufWriter::new(io::stdout().lock());
    for row in product {
        let mut bytes = [0; 3 * N];
        for (slot, value) in bytes.chunks_exact_mut(3).zip(row) {
            slot.copy_from_slice(&value.to_le_bytes()[..3]);
        }
        output.write_all(&bytes)?;
    }
    output.flush()
}

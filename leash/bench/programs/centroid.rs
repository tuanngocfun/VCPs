// Stream the same labeled records, half-up means and digit-major predictions as Leash.
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::process::ExitCode;

const PIXELS: usize = 784;
const DIGITS: usize = 10;

fn classify(image: &[u8; PIXELS], centers: &[[i64; PIXELS]]) -> u8 {
    let mut winner = 0;
    let mut minimum = PIXELS as i64 * 255 * 255 + 1;
    for (digit, center) in centers.iter().enumerate() {
        let mut distance = 0i64;
        for (&value, &mean) in image.iter().zip(center) {
            let delta = i64::from(value) - mean;
            distance += delta * delta;
        }
        if distance < minimum {
            winner = digit as u8;
            minimum = distance;
        }
    }
    winner
}

fn run() -> Result<(), u8> {
    let mut input = BufReader::new(io::stdin().lock());
    let mut output = BufWriter::new(io::stdout().lock());
    let mut counts = [0i64; DIGITS];
    let mut centers = [[0i64; PIXELS]; DIGITS];
    let mut label = [0u8; 1];
    let mut image = [0u8; PIXELS];
    for _ in 0..60_000 {
        input.read_exact(&mut label).map_err(|_| 10u8)?;
        let digit = usize::from(label[0]);
        if digit >= DIGITS {
            return Err(10);
        }
        input.read_exact(&mut image).map_err(|_| 11u8)?;
        counts[digit] += 1;
        for (total, &value) in centers[digit].iter_mut().zip(&image) {
            *total += i64::from(value);
        }
    }
    for (center, &n) in centers.iter_mut().zip(&counts) {
        if n == 0 {
            return Err(12);
        }
        for value in center {
            *value = (*value + n / 2) / n;
        }
    }
    for center in &centers {
        for (value, &mean) in image.iter_mut().zip(center) {
            *value = mean as u8;
        }
        output.write_all(&image).map_err(|_| 15u8)?;
    }
    for _ in 0..10_000 {
        input.read_exact(&mut image).map_err(|_| 13u8)?;
        output.write_all(&[classify(&image, &centers)]).map_err(|_| 15u8)?;
    }
    if input.read(&mut label).map_err(|_| 14u8)? != 0 {
        return Err(14);
    }
    output.flush().map_err(|_| 15u8)
}

fn main() -> ExitCode {
    ExitCode::from(run().err().unwrap_or(0))
}

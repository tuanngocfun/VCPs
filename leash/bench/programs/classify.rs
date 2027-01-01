// Input is a digit-major model and 1,000 unlabeled images.
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::process::ExitCode;

const SIDE: usize = 28;
const PIXELS: usize = SIDE * SIDE;
const TEMPLATES: usize = 160;
const PER_DIGIT: usize = 16;

fn candidate_distance(image: &[u8; PIXELS], center: &[i64; PIXELS], minimum: i64) -> i64 {
    let mut distance = 0i64;
    for row in 0..SIDE {
        let first = (13 + (row % 2) * row - row / 2) * SIDE;
        let start = first..first + SIDE;
        for (&value, &mean) in image[start.clone()].iter().zip(&center[start]) {
            let delta = i64::from(value) - mean;
            distance += delta * delta;
        }
        if distance >= minimum {
            return distance;
        }
    }
    distance
}

fn run() -> Result<(), u8> {
    let mut input = BufReader::new(io::stdin().lock());
    let mut output = BufWriter::new(io::stdout().lock());
    let mut centers = vec![[0i64; PIXELS]; TEMPLATES];
    let mut image = [0u8; PIXELS];
    for center in &mut centers {
        input.read_exact(&mut image).map_err(|_| 11u8)?;
        for (mean, &value) in center.iter_mut().zip(&image) {
            *mean = i64::from(value);
        }
    }
    for _ in 0..1_000 {
        input.read_exact(&mut image).map_err(|_| 13u8)?;
        let mut winner = 0;
        let mut minimum = PIXELS as i64 * 255 * 255 + 1;
        for (id, center) in centers.iter().enumerate() {
            let distance = candidate_distance(&image, center, minimum);
            if distance < minimum {
                winner = id;
                minimum = distance;
            }
        }
        output.write_all(&[(winner / PER_DIGIT) as u8]).map_err(|_| 15u8)?;
    }
    if input.read(&mut [0u8; 1]).map_err(|_| 14u8)? != 0 {
        return Err(14);
    }
    output.flush().map_err(|_| 15u8)
}

fn main() -> ExitCode {
    ExitCode::from(run().err().unwrap_or(0))
}

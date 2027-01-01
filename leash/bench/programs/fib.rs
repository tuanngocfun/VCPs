use std::io::{self, Read};

fn fib(n: i64) -> i64 {
    if n < 2 { return n; }
    fib(n - 1) + fib(n - 2)
}

fn main() {
    let mut input = Vec::new();
    io::stdin().take(2).read_to_end(&mut input).unwrap();
    if input.len() != 1 || input[0] > 35 { std::process::exit(2); }
    println!("{}", fib(input[0].into()));
}

# Training and testing on MNIST in Leash

[centroid.lsh](centroid.lsh) learns a handwritten digit classifier from 60,000 labeled images, then predicts 10,000 held-out digits. Training, integer rounding, distance calculations and prediction all run in the compiled Leash program. Python checks the dataset, supplies the input stream and independently scores the outputs.

## Run

From the `leash` directory, use a Python 3 environment with NumPy and the native compiler prerequisites.

```sh
python3 native/mnist/run.py --out build/mnist
```

The runner first tries the [TensorFlow Datasets MNIST mirror and SHA-256 manifest](https://github.com/tensorflow/datasets/blob/master/tensorflow_datasets/url_checksums/mnist.txt), then the [torchvision MNIST S3 mirror](https://github.com/pytorch/vision/blob/main/torchvision/datasets/mnist.py). It verifies all four compressed files, IDX types, shapes, label ranges and split sizes. Subsequent runs can use the verified files under `build/mnist/work/`. Keep that work folder out of published artifacts. It contains the original data, a local input stream and the platform-specific executable.

| Output under `build/mnist` | Contents |
| --- | --- |
| `mnist.json` | Counts, held-out accuracy, reference agreement, hashes, environment and elapsed times |
| `mnist.log` | Retrieval, checks, native trial outcomes, median and confusion matrix |
| `mnist_predictions.csv` | Test index in original order, actual digit, Leash and NumPy predictions |
| `mnist_centroids.csv` | Ten rows without a header, one for each digit 0 through 9, each with 784 learned intensity values |
| `mnist_confusion.csv` | True digits down the rows, predicted digits across the columns |

## What actually runs

Standard input is exactly 54,940,000 bytes. It begins with 60,000 records of one training label followed by 784 unsigned grayscale pixels in row-major order. The last 7,840,000 bytes are test pixels alone. The scoring process retains all test labels. Native standard output consists of 7,840 centroid bytes followed by 10,000 predicted digits, one byte per prediction. To repeat the executable directly on Linux or macOS after a successful run, use the following commands.

```sh
cd build/mnist
./work/centroid < work/input.u8 > work/replay.u8
python3 -c 'from pathlib import Path; import hashlib, json; print(hashlib.sha256(Path("work/replay.u8").read_bytes()).hexdigest() == json.loads(Path("mnist.json").read_text())["stdout_sha256"])'
```

The Leash program accumulates an integer sum for each pixel within each digit class. It divides by that digit's example count, rounding to the nearest byte with ties upward. For each test image it sums 784 squared differences against each of the ten learned templates. The smallest sum wins. Equal distances favor the lower digit.

The [independent evaluator](run.py) groups training rows with NumPy and computes each rounded mean as `(2 * sum + count) // (2 * count)`. Instead of reproducing the Leash distance loop, it maximizes `2 * dot(image, center) - dot(center, center)` by matrix multiplication. The omitted squared image norm is the same across all ten classes. On every trial the runner checks all model bytes, predictions and confusion counts. Any mismatch fails the run.

The first native launch warms up the system. Three more launches each retrain from scratch and predict the complete test split. Elapsed time includes process startup, input, calculation and output. It excludes downloading, unpacking, compiling, constructing inputs and checking outputs in NumPy. Hardware and load affect these observations. This baseline tests whether native Leash programs can train and apply a model with reproducible results. Perfect agreement between implementations is distinct from accuracy against the true digits.

"""Regression tests for /init sharing a serial port with Linux."""
import unittest

from run import verify

SERIAL = ("[    0.000000] Linux version 6.8.0 test\n"
          "[    0.000001] Kernel command line: rdinit=/init\n"
          "LEASH_PID\n1\nLEASH_LIMIT\n10000\nLEASH_COUNT\n1229\n"
          "LEASH_SUM\n5736396\nLEASH_DONE\n")
PRINTK = ("[    2.588844] tsc: Refined TSC clocksource calibration: 2445.407 MHz\n"
          "[    2.589881] clocksource: Switched to clocksource tsc\n")


class SerialTests(unittest.TestCase):
    def test_clock_calibration(self):
        expected = verify(SERIAL)
        for prefix in ("LEASH_PID", "LEASH_PID\n", "LEASH_SUM\n573", "LEASH_DO"):
            with self.subTest(prefix=prefix):
                self.assertEqual(verify(SERIAL.replace(prefix, prefix + PRINTK)), expected)

    def test_invalid_frames(self):
        for bad in ("", "2\n", "unexpected\n1\n", "1\nLEASH_PID\n1\n",
                    "[    2.588844] Kernel panic\n1\n", "[    2.588844] Oops: error\n1\n"):
            with self.subTest(bad=bad), self.assertRaises(RuntimeError):
                verify(SERIAL.replace("LEASH_PID\n1\n", "LEASH_PID\n" + bad))


if __name__ == "__main__":
    unittest.main()

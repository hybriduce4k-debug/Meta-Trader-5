import tempfile
import unittest
from pathlib import Path

import server


class BotControlTests(unittest.TestCase):
    def setUp(self):
        self.original_control = server.bot_control
        self.original_path = server.bot_control_path
        self.temp_directory = tempfile.TemporaryDirectory()
        server.bot_control_path = Path(self.temp_directory.name) / "bot-control.json"
        server.bot_control = dict(server.BOT_DEFAULTS)

    def tearDown(self):
        server.bot_control = self.original_control
        server.bot_control_path = self.original_path
        self.temp_directory.cleanup()

    def test_partial_updates_preserve_other_bot_settings(self):
        server.update_bot_control({"symbol": "EURUSD", "lots": 0.05, "enabled": False})

        updated = server.update_bot_control({"enabled": True})["control"]

        self.assertTrue(updated["enabled"])
        self.assertEqual(updated["symbol"], "EURUSD")
        self.assertEqual(updated["lots"], 0.05)

    def test_invalid_lot_size_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Lot size"):
            server.update_bot_control({"lots": 1.01})

    def test_restart_enables_bot_and_increments_restart_id(self):
        updated = server.update_bot_control({"restart": True})["control"]

        self.assertTrue(updated["enabled"])
        self.assertEqual(updated["restartId"], 1)

    def test_bridge_restart_loads_settings_but_starts_paused(self):
        server.update_bot_control({"symbol": "GBPUSD", "lots": 0.1, "enabled": True})

        restored = server.load_bot_control()

        self.assertFalse(restored["enabled"])
        self.assertEqual(restored["symbol"], "GBPUSD")
        self.assertEqual(restored["lots"], 0.1)


if __name__ == "__main__":
    unittest.main()

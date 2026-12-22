import struct
import unittest


XGIMI_TCP_MAGIC = b"\xff\xff\xe0\x4a"
XGIMI_SETTINGS_JSON = b'{"action":50036,"commonCmd":{"action":"3","code":"12","type":"inst"}}'


def build_ble_wake_payload(bt_mac: str) -> bytes:
    addr = bytes.fromhex(bt_mac.replace(":", ""))
    assert len(addr) == 6
    return b"\x00" + addr[::-1] + bytes.fromhex("ffffff3243524b544d")


def pack_tcp_13145_frame(payload: bytes) -> bytes:
    return XGIMI_TCP_MAGIC + struct.pack(">I", len(payload)) + payload


class TestXgimiProtocol(unittest.TestCase):
    def test_ble_wake_payload_format(self):
        p = build_ble_wake_payload("AA:BB:CC:DD:EE:FF")
        self.assertEqual(len(p), 16)
        self.assertEqual(p.hex(), "00ffeeddccbb" + "aa" + "ffffff3243524b544d" if False else "00ffeeddccbbaaffffff3243524b544d")

    def test_tcp_13145_settings_frame(self):
        frame = pack_tcp_13145_frame(XGIMI_SETTINGS_JSON)
        self.assertEqual(frame[:4], XGIMI_TCP_MAGIC)
        length = struct.unpack(">I", frame[4:8])[0]
        self.assertEqual(length, len(XGIMI_SETTINGS_JSON))
        self.assertEqual(frame[8:], XGIMI_SETTINGS_JSON)


if __name__ == "__main__":
    unittest.main()

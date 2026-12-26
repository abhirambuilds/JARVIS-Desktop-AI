import unittest
from unittest.mock import AsyncMock, Mock

from workload import Inference, payload


class ProtocolTests(unittest.IsolatedAsyncioTestCase):
    def test_equal_inputs(self):
        cpu, gpu = payload("CPU"), payload("Vulkan")
        self.assertEqual(cpu["options"].pop("num_gpu"), 0)
        self.assertGreater(gpu["options"].pop("num_gpu"), 0)
        self.assertEqual(cpu, gpu)

    async def test_memory_placement(self):
        runner = Inference()
        response = Mock()
        runner.client = AsyncMock()
        runner.client.get.return_value = response
        for size, mode, invalid in [(0, "CPU", "Vulkan"), (100, "Vulkan", "CPU")]:
            response.raise_for_status.return_value.json.return_value = {
                "models": [{"name": "qwen3:4b", "size_vram": size}]}
            self.assertEqual(await runner.verify(mode), size)
            with self.assertRaises(RuntimeError):
                await runner.verify(invalid)

    async def test_missing_model(self):
        runner = Inference()
        runner.client = AsyncMock()
        response = Mock()
        response.raise_for_status.return_value.json.return_value = {"models": []}
        runner.client.get.return_value = response
        with self.assertRaises(RuntimeError):
            await runner.verify("CPU")

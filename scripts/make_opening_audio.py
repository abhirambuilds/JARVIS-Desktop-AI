"""Render the original JARVIS startup effects. Requires NumPy and FFmpeg."""

from pathlib import Path
import subprocess
import tempfile
import wave

import numpy as np

RATE = 48_000
DURATION = 11.8
RNG = np.random.default_rng(2602)
MIX = np.zeros((round(RATE * DURATION), 2))


def clock(duration):
    return np.arange(round(duration * RATE)) / RATE


def add(start, samples, gain, pan=0):
    frame = round(start * RATE)
    count = min(len(samples), len(MIX) - frame)
    position = np.broadcast_to(pan, samples.shape)[:count]
    angle = (position + 1) * np.pi / 4
    stereo = np.column_stack((np.cos(angle), np.sin(angle)))
    MIX[frame:frame + count] += samples[:count, None] * stereo * gain


def chirp(t, start_hz, end_hz):
    progress = t / (len(t) / RATE)
    frequency = start_hz * (end_hz / start_hz) ** progress
    return np.cumsum(frequency) * (2 * np.pi / RATE)


def envelope(t, attack, release):
    end = len(t) / RATE
    ramp = np.minimum(np.clip(t / attack, 0, 1), np.clip((end - t) / release, 0, 1))
    return np.sin(ramp * np.pi / 2) ** 2


def air(start, duration, low, high, gain, left, right):
    t = clock(duration)
    frequencies = np.fft.rfftfreq(len(t), 1 / RATE)
    spectrum = np.fft.rfft(RNG.normal(size=len(t)))
    spectrum *= (frequencies / np.maximum(frequencies, low)) ** 2
    spectrum *= np.exp(-(frequencies / high) ** 2)
    noise = np.fft.irfft(spectrum, n=len(t))
    noise /= max(np.std(noise), 1e-6)
    sound = np.tanh(noise * .7) * envelope(t, duration * .57, duration * .38)
    add(start, sound, gain, np.linspace(left, right, len(t)))


def servo(start, duration, low, high, gain, pan=0):
    t = clock(duration)
    carrier = chirp(t, low, high)
    chatter = chirp(t, 23, 65)
    motor = np.sin(carrier + .9 * np.sin(carrier * 2.27))
    motor += .26 * np.sin(carrier * 3.9)
    motor *= (.68 + .32 * np.cos(chatter)) * envelope(t, .025, duration * .50)
    add(start, motor, gain, pan)
    add(start + .068, motor, gain * .18, -pan)


def latch(start, gain, pan=0):
    t = clock(.34)
    impact = .86 * np.sin(chirp(t, 115, 37)) * np.exp(-t * 17)
    metal = np.sin(2 * np.pi * 927 * t) + .44 * np.sin(2 * np.pi * 1647 * t)
    signal = (impact + .21 * metal * np.exp(-t * 37)) * envelope(t, .003, .08)
    add(start, signal, gain, pan)


# Startup target and alignment.
latch(.08, .31)
servo(.19, .27, 410, 820, .11, -.22)
servo(.57, .16, 805, 470, .09, .26)
air(.94, 2.83, 130, 2150, .22, -.6, .6)
servo(1.08, 2.66, 43, 198, .18, np.linspace(-.43, .41, len(clock(2.66))))
for start, pitch, pan in [(1.40, 475, -.62), (1.94, 565, .54), (2.44, 680, -.35), (2.96, 765, .42), (3.37, 835, 0)]:
    servo(start, .23, pitch, pitch * 1.43, .07, pan)

# Earth clears the tunnel and the tracking arc snaps into place.
air(3.49, 1.35, 410, 3700, .25, .46, -.46)
latch(3.98, .56)
servo(4.06, 1.32, 221, 91, .18)
air(4.56, 2.77, 145, 1020, .06, -.27, .27)
servo(5.37, .46, 495, 660, .055, -.4)
servo(6.44, .40, 650, 528, .046, .4)

# Mechanical separation and reassembly of the seven discs.
air(7.30, 1.19, 340, 5100, .20, -.67, .67)
for index in range(7):
    position = (index - 3) / 4
    latch(7.67 + index * .191, .23, position)
    servo(7.72 + index * .191, .31, 300 + index * 38, 168 + index * 24, .082, position)
servo(9.28, 1.20, 273, 54, .20, np.linspace(.42, -.42, len(clock(1.20))))
air(9.46, 1.35, 230, 3300, .23, .62, -.62)

# One last low impact, then the two workspace panels dock.
latch(10.53, .61)
for start, pan in [(10.75, -.62), (11.02, .62)]:
    servo(start, .35, 557, 255, .125, pan)
    latch(start + .19, .19, pan)
air(10.59, 1.19, 330, 2200, .075, -.28, .28)

# Leave space at the peak and bring the effect to silence at both ends.
MIX *= envelope(clock(DURATION), .02, .13)[:, None]
MIX *= .71 / np.max(np.abs(MIX))
pcm = (MIX * 32767).astype('<i2')

destination = Path(__file__).resolve().parents[1] / 'src' / 'assets' / 'opening-effects.ogg'
destination.parent.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory() as temp:
    wav = Path(temp) / 'opening-effects.wav'
    with wave.open(str(wav), 'wb') as out:
        out.setparams((2, 2, RATE, len(pcm), 'NONE', 'not compressed'))
        out.writeframes(pcm.tobytes())
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(wav),
                    '-c:a', 'libvorbis', '-q:a', '5', str(destination)], check=True)

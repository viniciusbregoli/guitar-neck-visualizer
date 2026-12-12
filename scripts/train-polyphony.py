# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["numpy==2.4.6", "soundfile==0.13.1", "torch==2.15.0"]
# ///
"""Build the browser classifier from Guitar-TECHS single notes. See README."""

import copy
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from torch import nn

rng = np.random.default_rng(350)
torch.manual_seed(350)
torch.set_num_threads(4)

RATE, LENGTH, SIZE = 12000, 1320, 4096
MIDIS = np.arange(36, 87)
OPEN = np.array([40, 45, 50, 55, 59, 64])
bins = 440 * 2 ** ((np.arange(32, 110, 0.5) - 69) / 12) * SIZE / RATE
left = bins.astype(int)
weight = bins - left
window = np.hanning(LENGTH)
time = np.arange(LENGTH) / RATE


def spectra(samples):
    power = np.abs(np.fft.rfft(samples * window, SIZE)) ** 2
    bands = power[:, left] * (1 - weight) + power[:, left + 1] * weight
    return bands / np.maximum(bands.max(axis=1, keepdims=True), 1e-12)


def recordings(path):
    data, rate = sf.read(path, dtype="float32")
    if data.ndim == 2:
        data = data.mean(axis=1)
    notes = []
    for slot in range(138):
        start = max(0, slot * 4 * rate - rate // 5)
        segment = data[start : slot * 4 * rate + rate // 2]
        blocks = np.abs(segment.reshape(-1, rate // 200)).mean(axis=1)
        attack = np.argmax(blocks > blocks.max() * 0.55)
        notes.append(start + attack * (rate // 200))
    bank = []
    pitches = np.repeat(OPEN, 23) + np.tile(np.arange(23), 6)
    for midi in MIDIS:
        ids = rng.choice(np.flatnonzero(abs(pitches - midi) <= 4), 96)
        offsets = rng.uniform(0, 0.7, len(ids)) ** 2 * 2 - 0.025
        ratio = 2 ** ((midi - pitches[ids] + rng.normal(-0.04, 0.13, len(ids))) / 12)
        pos = (
            np.array(notes)[ids, None]
            + (offsets[:, None] + time * ratio[:, None]) * rate
        )
        index = np.maximum(pos, 0).astype(int)
        wave = data[index] + (data[index + 1] - data[index]) * (pos - index)
        bank.append(spectra(wave))
    return np.array(bank)


def synthetic():
    bank = []
    for midi in MIDIS:
        fundamental = 440 * 2 ** ((midi - 69 + rng.normal(0, 0.14, (96, 1))) / 12)
        stretch = 10 ** rng.uniform(-5, -3.4, (96, 1))
        decay = rng.uniform(0.65, 2.2, (96, 1))
        wave = np.zeros((96, LENGTH))
        for h in range(1, 15):
            frequency = fundamental * h * np.sqrt(1 + stretch * h**2)
            gain = rng.uniform(0.1, 1, (96, 1)) * h**-decay
            if h > 1:
                gain[:12] = 0
            wave += (
                gain
                * (frequency < RATE / 2)
                * np.sin(2 * np.pi * frequency * time + rng.random((96, 1)) * 6.28)
            )
        bank.append(spectra(wave))
    return np.array(bank)


def mixes(banks, count):
    # Randomize string subsets, hand position and dynamics. Include unrelated
    # pitches as well so a particular chord shape never implies an extra note.
    start = rng.integers(-3, 18, (count, 1))
    pitches = OPEN + start + rng.integers(0, 5, (count, 6))
    pitches[: count // 3] = rng.integers(36, 87, (count // 3, 6))
    shapes = np.array(
        [
            [0, 2, 2, 1, 0, 0],
            [0, 2, 2, 0, 0, 0],
            [0, 0, 2, 2, 2, 0],
            [0, 0, 2, 2, 1, 0],
            [0, 3, 2, 0, 1, 0],
            [3, 2, 0, 0, 0, 3],
            [0, 0, 0, 2, 3, 2],
            [0, 0, 0, 0, 0, 0],
        ]
    )
    group = slice(count // 3, count // 2)
    pitches[group] = (
        OPEN + start[group] + shapes[rng.integers(len(shapes), size=len(start[group]))]
    )
    pitches -= 36
    # Include repeat attacks on a string that is still ringing.
    mask = rng.random((count, 6)) < rng.uniform(0, 0.94, (count, 1))
    mask[np.arange(count), rng.integers(6, size=count)] = True
    labels = np.zeros((count, len(MIDIS)), np.float32)
    labels[np.where(mask)[0], pitches[mask]] = 1
    players = rng.integers(len(banks), size=(count, 1))
    versions = rng.integers(banks.shape[2], size=(count, 6))
    gains = 10 ** rng.uniform(-1.6, 0, (count, 6)) * mask
    added = rng.random((count, 6)) < rng.uniform(0, 0.5, (count, 1))
    added[np.arange(count), rng.integers(6, size=count)] = True
    added[: count // 4] = True
    added[count // 4 : count // 3] = False
    attack = mask & added
    onset = np.zeros_like(labels)
    onset[np.where(attack)[0], pitches[attack]] = 1
    targets = np.concatenate((labels, onset), axis=1)
    spectra = banks[players, pitches, versions]
    power = np.einsum("ijk,ij->ik", spectra, gains, dtype=np.float32, casting="unsafe")
    old = gains * 10 ** rng.uniform(-0.15, 0.4, (count, 6))
    old[added] = 0
    before = np.einsum("ijk,ij->ik", spectra, old, dtype=np.float32, casting="unsafe")
    again = attack & (rng.random((count, 6)) < 0.14)
    before += np.einsum(
        "ijk,ij->ik",
        banks[players, pitches, (versions + 1) % banks.shape[2]],
        gains * again * 10 ** rng.uniform(-1.8, -0.45, (count, 6)),
        dtype=np.float32,
        casting="unsafe",
    )
    noise = 10 ** rng.uniform(-7, -3.7, (count, 1))
    cutoff = rng.uniform(33, 65, (count, 1))
    eq = -np.maximum(0, cutoff - np.arange(32, 110, 0.5)) * rng.uniform(
        0, 1.8, (count, 1)
    )
    eq += rng.normal(0, 3, (count, 1)) * np.linspace(-1, 1, len(bins))

    def db(x):
        x += rng.uniform(0.1, 1, x.shape) * noise
        return 10 * np.log10(x) + eq + rng.normal(0, 1.7, x.shape)

    now = db(power)
    prev = db(before)
    features = np.concatenate((now, prev), axis=1)
    features = np.maximum(0, 1 + (features - now.max(axis=1, keepdims=True)) / 45)
    return torch.from_numpy(features.astype(np.float32)), torch.from_numpy(targets)


def network():
    return nn.Sequential(
        nn.Linear(2 * len(bins), 384),
        nn.ReLU(),
        nn.Linear(384, 256),
        nn.ReLU(),
        nn.Linear(256, 102),
    )


def save(model):
    if not all(torch.isfinite(p).all() for p in model.parameters()):
        raise ValueError("Non-finite model weights")
    with Path("src/polyphony.bin").open("wb") as out:
        for p in model.parameters():
            p.detach().numpy().astype("<f4").tofile(out)


def fine_tune(base, recording, labels):
    model = network()
    raw = np.fromfile(base, dtype="<f4")
    if len(raw) != sum(p.numel() for p in model.parameters()):
        raise ValueError("Unexpected polyphony model size")
    with torch.no_grad():
        for p in model.parameters():
            p.copy_(torch.from_numpy(raw[: p.numel()]).reshape(p.shape))
            raw = raw[p.numel() :]

    audio, rate = sf.read(recording, dtype="float32", always_2d=True)
    audio = audio.mean(axis=1)
    starts, pitches = np.loadtxt(
        labels, delimiter=",", skiprows=1, usecols=(0, 1), ndmin=2
    ).T
    if not len(starts) or not np.isin(pitches, MIDIS).all():
        raise ValueError("Expected labeled notes in the model's MIDI range")
    if not ((starts >= 0.034) & (starts + 0.25 <= len(audio) / rate)).all():
        raise ValueError("Missing audio around a labeled attack")

    # Keep synthetic examples where a small pitch shift cannot reach the target.
    generic = synthetic().astype(np.float32)
    personal = generic.copy()
    for i, midi in enumerate(MIDIS):
        nearby = np.flatnonzero(abs(pitches - midi) <= 4)
        if not len(nearby):
            continue
        ids = rng.choice(nearby, personal.shape[1])
        ratio = 2 ** ((midi - pitches[ids] + rng.normal(0, 0.1, len(ids))) / 12)
        offsets = rng.uniform(-0.034, 0.103, (len(ids), 1))
        pos = (starts[ids, None] + offsets + time * ratio[:, None]) * rate
        j = pos.astype(int)
        if j.max() + 1 >= len(audio):
            raise ValueError("Pitch shift exceeds available audio")
        wave = audio[j] + (audio[j + 1] - audio[j]) * (pos - j)
        personal[i] = spectra(wave)

    # A short recording covers too little of the neck to relearn the hidden
    # layers. Keep them fixed and preserve the old outputs on generic mixtures.
    encoder = model[:-1].requires_grad_(False)
    head = model[-1]
    teacher = copy.deepcopy(head).requires_grad_(False)
    optimizer = torch.optim.AdamW(head.parameters(), lr=0.001)
    loss_fn = nn.BCEWithLogitsLoss()
    for epoch in range(3):
        x, y = mixes(personal[None], 4096)
        other, _ = mixes(generic[None], 4096)
        features = encoder(x)
        generic_features = encoder(other)
        original = teacher(generic_features).sigmoid()
        for inputs, targets, replay, expected in zip(
            features.split(128),
            y.split(128),
            generic_features.split(128),
            original.split(128),
        ):
            loss = loss_fn(head(inputs), targets) + loss_fn(head(replay), expected)
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
        print(epoch + 1, "last batch loss", round(loss.item(), 5), flush=True)
    save(model)


def train():
    banks = np.stack([recordings(p) for p in sys.argv[1:]] + [synthetic()]).astype(
        np.float32
    )
    model = network()
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.003)
    loss_fn = nn.BCEWithLogitsLoss()
    test_x, test_y = mixes(banks, 2048)
    for epoch in range(40):
        if epoch in (26, 35):
            optimizer.param_groups[0]["lr"] *= 0.35
        for _ in range(8):
            x, y = mixes(banks, 4096)
            for inputs, targets in zip(x.split(256), y.split(256)):
                loss = loss_fn(model(inputs), targets)
                optimizer.zero_grad()
                loss.backward()
                optimizer.step()
        with torch.no_grad():
            predictions = model(test_x) > 0
            score = (
                2 * (predictions * test_y).sum() / (predictions.sum() + test_y.sum())
            )
            print(epoch + 1, "synthetic frame F1", round(score.item(), 4), flush=True)
    save(model)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--fine-tune"]:
        fine_tune(*sys.argv[2:])
    else:
        train()

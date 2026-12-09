"""The single place that fixes random seeds (AGENTS.md section 9.1)."""

import random

import numpy as np

SEED = 42


def set_global_seed(seed: int = SEED) -> None:
    random.seed(seed)
    # Legacy global numpy state, for any library that still reads it. Our own code passes SEED to
    # np.random.default_rng and to scikit-learn's random_state explicitly.
    np.random.seed(seed)

"""The single place that fixes random seeds (AGENTS.md section 9.1)."""

import random

SEED = 42


def set_global_seed(seed: int = SEED) -> None:
    random.seed(seed)
    # numpy is seeded here too once it is added in Phase 4:
    # np.random.seed(seed)

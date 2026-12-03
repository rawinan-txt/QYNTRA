"""Indicator and strategy tests with hand-computed expectations. Series are hand-written FIXTURES."""
import numpy as np
import pandas as pd
import pytest

from goldquant.backtest.indicators import ema, rsi
from goldquant.backtest.strategies import STRATEGIES, InvalidParams, InvalidStrategy, get_strategy


def test_ema_sma_seeded():
    # n=3, alpha=0.5. seed idx2 = (2+4+6)/3 = 4; idx3 = .5*5+.5*4 = 4.5; idx4 = .5*9+.5*4.5 = 6.75
    out = ema([2, 4, 6, 5, 9], 3)
    assert np.isnan(out[:2]).all()
    assert out[2:] == pytest.approx([4.0, 4.5, 6.75])


def test_ema_too_short_is_all_nan():
    assert np.isnan(ema([1, 2], 3)).all()


def test_rsi_wilder_hand_computed():
    # close 10,11,10,12,11,13 ; n=3. gains [1,0,2,0,2], losses [0,1,0,1,0]
    # seed idx3: ag=1, al=1/3 -> RS=3 -> RSI=75
    # idx4: ag=(1*2+0)/3=2/3, al=(1/3*2+1)/3=5/9 -> RS=1.2 -> RSI=100-100/2.2=54.5454...
    # idx5: ag=(2/3*2+2)/3=10/9, al=(5/9*2)/3=10/27 -> RS=3 -> RSI=75
    out = rsi([10, 11, 10, 12, 11, 13], 3)
    assert np.isnan(out[:3]).all()
    assert out[3:] == pytest.approx([75.0, 100 - 100 / 2.2, 75.0])


def test_rsi_edge_cases():
    assert rsi([1, 2, 3, 4, 5], 3)[3] == 100.0  # no losses
    assert rsi([5, 5, 5, 5, 5], 3)[3] == 50.0   # no movement


def test_ema_cross_target_hand_computed():
    # fast=2 (alpha 2/3), slow=3 (alpha 1/2); close 10,10,10,10,12,14,8,4,2
    # i4: fast 11.333 > slow 11 and prev equal -> cross up (+1). i5: 13.11 vs 12.5 stays +1.
    # i6: fast 9.70 < slow 10.25, prev fast>slow -> cross down (-1). i7,i8 stay -1.
    df = pd.DataFrame({"close": [10, 10, 10, 10, 12, 14, 8, 4, 2]})
    t = STRATEGIES["ema_cross"].target(df, {"fast": 2, "slow": 3})
    assert t.tolist() == [0, 0, 0, 0, 1, 1, -1, -1, -1]


def test_ema_cross_never_enters_mid_trend():
    t = STRATEGIES["ema_cross"].target(pd.DataFrame({"close": [1, 2, 3, 4, 5, 6]}), {"fast": 2, "slow": 3})
    assert t.tolist() == [0] * 6


def test_rsi_reversion_target_hand_computed():
    # period 3, close 10,11,10,12,11,13,9,8,12 -> RSI nan,nan,nan,75,54.5,75,31.9,26.3,64.3
    # i3 75>70 -> -1 ; i4 54.5>50 stay -1 ; i5 stay -1 ; i6 31.9<=50 exit 0 ;
    # i7 26.3<30 -> +1 ; i8 64.3>=50 exit 0
    df = pd.DataFrame({"close": [10, 11, 10, 12, 11, 13, 9, 8, 12]})
    t = STRATEGIES["rsi_reversion"].target(df, {"period": 3})
    assert t.tolist() == [0, 0, 0, -1, -1, -1, 0, 1, 0]


def _fixture_close(n=300):
    # deterministic synthetic TEST FIXTURE (not market data)
    i = np.arange(n)
    return 2000 + 25 * np.sin(i / 7.0) + 12 * np.sin(i / 3.1) + 0.05 * i


@pytest.mark.parametrize("sid,params", [("ema_cross", {"fast": 5, "slow": 12}), ("rsi_reversion", {"period": 6})])
def test_no_lookahead(sid, params):
    df = pd.DataFrame({"close": _fixture_close()})
    s = STRATEGIES[sid]
    full = s.target(df, params)
    assert np.abs(full).sum() > 0
    for k in (20, 77, 150, 299):
        part = s.target(df.iloc[: k + 1], params)
        assert part.tolist() == full[: k + 1].tolist()


def test_param_resolution_and_errors():
    s = get_strategy("ema_cross")
    assert s.resolve({}) == {"fast": 20, "slow": 50}
    assert s.resolve({"fast": 5.0})["fast"] == 5
    for bad in ({"fast": 2.5}, {"fast": 60}, {"fast": 1}, {"nope": 1}, {"fast": "a"}, {"fast": True}, {"slow": 2000}):
        with pytest.raises(InvalidParams):
            s.resolve(bad)
    with pytest.raises(InvalidParams):
        get_strategy("rsi_reversion").resolve({"oversold": 40, "exit_level": 35})
    with pytest.raises(InvalidStrategy):
        get_strategy("nope")

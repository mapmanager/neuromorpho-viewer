"""Fetch NeuroMorpho.Org metadata and standardized .CNG.swc files for one paper.

    uv run fetch_neuromorpho.py [PMID]

Without a PMID, fetches Luo et al., 2024, PMID 39576005. Files go to tmp/nmo_<PMID>/, which git ignores.
"""

from __future__ import annotations

import json
import ssl
import sys
from pathlib import Path
from typing import Any

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.ssl_ import create_urllib3_context

PMID = "39576005"
# UI filter label is "pmid"; neuron API field is reference_pmid (list).
API_PMID_FIELD = "reference_pmid"
DOI = "10.1002/cne.70001"
EXPECTED_COUNT = 136
BASE = "https://neuromorpho.org"
TIMEOUT = 60


class _LegacySSLAdapter(HTTPAdapter):
    """Retry-friendly adapter for hosts that fail with default OpenSSL settings."""

    def init_poolmanager(self, *args, **kwargs):
        ctx = create_urllib3_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        ctx.set_ciphers("DEFAULT:@SECLEVEL=1")
        kwargs["ssl_context"] = ctx
        return super().init_poolmanager(*args, **kwargs)


def _session() -> requests.Session:
    session = requests.Session()
    session.headers.update({"User-Agent": "neuromorpho-viewer-fetch/0.1"})
    return session


def _get_json(session: requests.Session, path: str, params: dict[str, Any]) -> dict[str, Any]:
    url = f"{BASE}{path}"
    try:
        response = session.get(url, params=params, timeout=TIMEOUT)
        response.raise_for_status()
        return response.json()
    except requests.RequestException:
        # NeuroMorpho.Org sometimes needs a loosened SSL context.
        legacy = _session()
        legacy.mount("https://", _LegacySSLAdapter())
        response = legacy.get(url, params=params, timeout=TIMEOUT)
        response.raise_for_status()
        # Reuse the working adapter for later downloads.
        session.mount("https://", _LegacySSLAdapter())
        return response.json()


def _neurons(data: dict[str, Any]) -> list[dict[str, Any]]:
    return list(data.get("_embedded", {}).get("neuronResources", []) or [])


def _has_pmid(neuron: dict[str, Any]) -> bool:
    value = neuron.get(API_PMID_FIELD) or neuron.get("pmid") or []
    if isinstance(value, list):
        return any(str(item).strip() == PMID for item in value)
    return PMID in str(value).replace(" ", "")


def _fetch_by_pmid(session: requests.Session, pmid: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    query = {"q": f"{API_PMID_FIELD}:{pmid}", "size": 200}
    data = _get_json(session, "/api/neuron/select", query)
    neurons = _neurons(data)
    for page in range(1, data.get("page", {}).get("totalPages", 1)):
        neurons += _neurons(_get_json(session, "/api/neuron/select", {**query, "page": page}))
    return neurons, data


def _fetch_fallback(session: requests.Session) -> list[dict[str, Any]]:
    """Retry via DOI, then archive names discovered from any hit that carries this PMID."""
    for query in (f"reference_doi:{DOI}", f'doi:"{DOI}"'):
        data = _get_json(session, "/api/neuron/select", {"q": query, "size": 200})
        neurons = _neurons(data)
        if neurons:
            return neurons

    # Last resort: known study archive names if literature index is empty.
    for archive in ("Rolemage", "Luo_Role", "Role", "Luo"):
        data = _get_json(
            session,
            "/api/neuron/select",
            {"q": f"archive:{archive}", "size": 500},
        )
        matched = [neuron for neuron in _neurons(data) if _has_pmid(neuron)]
        if matched:
            return matched
    return []


def _download_swc(session: requests.Session, neuron: dict[str, Any], out: Path) -> Path:
    archive = str(neuron["archive"]).lower()
    name = str(neuron["neuron_name"])
    target = out / f"{name}.CNG.swc"
    if target.exists() and target.stat().st_size > 0:
        return target
    url = f"{BASE}/dableFiles/{archive}/CNG%20version/{name}.CNG.swc"
    try:
        response = session.get(url, timeout=TIMEOUT)
        response.raise_for_status()
    except requests.RequestException:
        legacy = _session()
        legacy.mount("https://", _LegacySSLAdapter())
        response = legacy.get(url, timeout=TIMEOUT)
        response.raise_for_status()
        session.mount("https://", _LegacySSLAdapter())
    target.write_bytes(response.content)
    return target


def main() -> int:
    pmid = sys.argv[1] if len(sys.argv) > 1 else PMID
    if len(sys.argv) > 2 or not pmid.isdigit():
        print("Usage: uv run fetch_neuromorpho.py [PMID]", file=sys.stderr)
        return 1
    is_example = pmid == PMID
    out = Path(__file__).resolve().parent / "tmp" / f"nmo_{pmid}"
    session = _session()

    neurons, data = _fetch_by_pmid(session, pmid)
    source = API_PMID_FIELD
    if not neurons and is_example:
        print(
            f"{API_PMID_FIELD}:{PMID} returned 0 neurons; trying DOI/archive fallback",
            file=sys.stderr,
        )
        neurons = _fetch_fallback(session)
        source = "fallback"
        data = {}

    if not neurons:
        print(f"No neurons found for PMID {pmid}", file=sys.stderr)
        return 1

    out.mkdir(parents=True, exist_ok=True)
    (out / "metadata.json").write_text(json.dumps(neurons, indent=2) + "\n", encoding="utf-8")
    print(f"source={source} returned={len(neurons)} page={data.get('page')}")
    print(f"wrote {out / 'metadata.json'}")
    if is_example and len(neurons) != EXPECTED_COUNT:
        print(
            f"warning: expected {EXPECTED_COUNT} neurons, got {len(neurons)}",
            file=sys.stderr,
        )

    for index, neuron in enumerate(neurons, start=1):
        path = _download_swc(session, neuron, out)
        print(f"[{index}/{len(neurons)}] {path.name}")

    print(f"done: {len(neurons)} cells in {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

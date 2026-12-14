"""Load named SQL statements from api/queries/*.sql files."""

from functools import lru_cache
from pathlib import Path

QUERY_DIR = Path(__file__).parent.parent / "queries"


@lru_cache(maxsize=None)
def query(name: str) -> str:
    """Return a named statement from a .sql file (name format: file.statement)."""
    file_name, separator, statement_name = name.partition(".")
    if not separator or not file_name.replace("_", "").isalnum() or not statement_name.replace("_", "").isalnum():
        raise ValueError(f"Invalid SQL query name: {name}")
    path = QUERY_DIR / f"{file_name}.sql"
    if not path.is_file():
        raise RuntimeError(f"SQL query file not found: {path.name}")

    statements: dict[str, list[str]] = {}
    active_name: str | None = None
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("-- name: "):
            active_name = line.removeprefix("-- name: ").strip()
            statements[active_name] = []
        elif active_name:
            statements[active_name].append(line)

    try:
        return "\n".join(statements[statement_name]).strip()
    except KeyError as error:
        raise RuntimeError(f"SQL query is not defined: {name}") from error

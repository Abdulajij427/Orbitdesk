import logging
import os
from concurrent.futures import ThreadPoolExecutor

logger = logging.getLogger(__name__)
_EXECUTOR = ThreadPoolExecutor(max_workers=int(os.getenv('ASYNC_WORKERS', '4')))


def _should_run_sync() -> bool:
    if os.getenv('ASYNC_TASKS_SYNC', '').strip() in ('1', 'true', 'True'):
        return True
    # Deterministic execution during pytest runs
    if os.getenv('PYTEST_CURRENT_TEST'):
        return True
    return False


def run_async(fn, *args, **kwargs):
    """
    Runs slow I/O tasks (webhooks, outbound email) off the main HTTP request thread
    in production, while executing synchronously in pytest for deterministic assertions.
    """
    if _should_run_sync():
        return fn(*args, **kwargs)

    def _safe_runner():
        try:
            fn(*args, **kwargs)
        except Exception:
            logger.exception('Async task failed: %s', getattr(fn, '__name__', str(fn)))

    _EXECUTOR.submit(_safe_runner)
    return None
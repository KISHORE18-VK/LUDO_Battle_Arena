# Code Quality Checklist

- [ ] Python: PEP 8, type hints on public functions, docstrings on modules/public APIs.
- [ ] TypeScript: strict mode, explicit return types, no `any` where avoidable.
- [ ] File size < 300 lines; split if exceeded.
- [ ] Comments explain *why*, not *what*.
- [ ] No duplicated functionality.
- [ ] Game engine has zero FastAPI/React/DB imports.
- [ ] Backend: `python3 -m pytest` passes.
- [ ] Frontend: `tsc --noEmit` clean (requires Node).
- [ ] Secrets not in code.

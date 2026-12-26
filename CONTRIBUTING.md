# Contributing to RustSwap

Thank you for your interest in improving **RustSwap**!

## Development Workflow

1. Fork this repository and create a topic branch:
   ```bash
   git checkout -b feat/my-improvement
   ```
2. Make your changes in either `rust-server/` or the web studio (`src/`, `server.ts`).
3. Run the relevant checks before opening a Pull Request:
   - **Web Studio**:
     ```bash
     npm run lint
     npm run build
     ```
   - **Rust Server**:
     ```bash
     cd rust-server
     cargo fmt --check
     cargo check
     ```
4. Submit a Pull Request with a concise description of what changed and how you tested it.

## Guidelines

- Keep PRs focused and well-scoped.
- Do not commit large `.onnx` model weights or private API keys.
- Preserve responsible-use framing and clear documentation.

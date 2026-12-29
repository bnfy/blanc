# Encrypted media sample

Two of Chromium's own test files (`media/test/data/` at the desktop lane's pinned
version), unmodified; `LICENSE` is Chromium's. `native-protected-media.mjs` loads
`bear-a_enc-a.webm`, a short encrypted Vorbis track, without a key: media Blanc
can't play, however ordinary its element looks. `bear-opus.webm`, not encrypted, is
a stream that starts late. Test-only: nothing ships them.

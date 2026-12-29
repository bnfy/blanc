#!/usr/bin/env python3
"""Saves a rectangle of the X display as a PNG, with only the system's libX11
and Python's standard library, so a hosted Linux runner needs no screenshot
tool. Used by lib/screen-capture.mjs.
  python3 x11-grab.py out.png x y width height
"""
import ctypes
import ctypes.util
import struct
import sys
import zlib


class XImage(ctypes.Structure):
    # The leading fields of Xlib's XImage, in Xlib.h's order.
    _fields_ = [('width', ctypes.c_int), ('height', ctypes.c_int), ('xoffset', ctypes.c_int),
                ('format', ctypes.c_int), ('data', ctypes.c_void_p), ('byte_order', ctypes.c_int),
                ('bitmap_unit', ctypes.c_int), ('bitmap_bit_order', ctypes.c_int),
                ('bitmap_pad', ctypes.c_int), ('depth', ctypes.c_int), ('bytes_per_line', ctypes.c_int),
                ('bits_per_pixel', ctypes.c_int), ('red_mask', ctypes.c_ulong),
                ('green_mask', ctypes.c_ulong), ('blue_mask', ctypes.c_ulong)]


def grab(x, y, width, height):
    name = ctypes.util.find_library('X11') or 'libX11.so.6'
    xlib = ctypes.CDLL(name)
    xlib.XOpenDisplay.restype = ctypes.c_void_p
    xlib.XOpenDisplay.argtypes = [ctypes.c_char_p]
    xlib.XDefaultRootWindow.restype = ctypes.c_ulong
    xlib.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
    xlib.XGetImage.restype = ctypes.POINTER(XImage)
    xlib.XGetImage.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_int,
                               ctypes.c_uint, ctypes.c_uint, ctypes.c_ulong, ctypes.c_int]
    xlib.XCloseDisplay.argtypes = [ctypes.c_void_p]
    display = xlib.XOpenDisplay(None)
    if not display:
        raise SystemExit('No X display (DISPLAY is unset or unreachable)')
    try:
        root = xlib.XDefaultRootWindow(display)
        image = xlib.XGetImage(display, root, x, y, width, height, ctypes.c_ulong(-1).value, 2)  # ZPixmap
        if not image:
            raise SystemExit('XGetImage failed')
        im = image.contents
        if im.bits_per_pixel != 32 or im.red_mask != 0xFF0000 or im.blue_mask != 0xFF:
            raise SystemExit(f'Unexpected pixel layout: {im.bits_per_pixel} bpp, red {im.red_mask:#x}')
        data = ctypes.string_at(im.data, im.bytes_per_line * height)
        rows = []
        for row in range(height):
            line = data[row * im.bytes_per_line: row * im.bytes_per_line + width * 4]
            rgb = bytearray(width * 3)
            rgb[0::3] = line[2::4]
            rgb[1::3] = line[1::4]
            rgb[2::3] = line[0::4]
            rows.append(b'\x00' + bytes(rgb))
        return b''.join(rows)
    finally:
        xlib.XCloseDisplay(display)


def png(width, height, raw):
    def chunk(kind, body):
        return struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body) & 0xFFFFFFFF)
    header = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b'')


if __name__ == '__main__':
    if len(sys.argv) != 6:
        raise SystemExit('usage: x11-grab.py out.png x y width height')
    out, x, y, w, h = sys.argv[1], *map(int, sys.argv[2:])
    with open(out, 'wb') as f:
        f.write(png(w, h, grab(x, y, w, h)))

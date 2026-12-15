import zlib from 'node:zlib';

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[i] = c >>> 0;
}

const crc32 = (buffer) => {
    let crc = 0xffffffff;
    for (let i = 0; i < buffer.length; i++) {
        crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
};

const sanitizeZipEntryName = (name, usedNames) => {
    const cleaned = String(name || 'file')
        .replace(/^[\\/]+/, '')
        .replace(/\.{2,}[\\/]/g, '')
        .replace(/[<>:"|?*]/g, '_');

    let candidate = cleaned || 'file';
    let counter = 2;
    while (usedNames.has(candidate)) {
        const dotIdx = cleaned.lastIndexOf('.');
        if (dotIdx > 0) {
            candidate = `${cleaned.slice(0, dotIdx)}_${counter}${cleaned.slice(dotIdx)}`;
        } else {
            candidate = `${cleaned}_${counter}`;
        }
        counter++;
    }
    usedNames.add(candidate);
    return candidate;
};

/**
 * Builds an in-memory ZIP archive Buffer from [{ name, buffer }] entries using Node's built-in zlib.
 */
export const buildZipArchiveBuffer = (entries = []) => {
    const localParts = [];
    const centralParts = [];
    const usedNames = new Set();
    let offset = 0;
    let entryCount = 0;

    for (const item of entries) {
        if (!item?.buffer) continue;
        const rawBuffer = Buffer.isBuffer(item.buffer) ? item.buffer : Buffer.from(item.buffer);
        const compressed = zlib.deflateRawSync(rawBuffer);
        const entryName = sanitizeZipEntryName(item.name, usedNames);
        const nameBuf = Buffer.from(entryName, 'utf8');
        const crc = crc32(rawBuffer);

        const localHeader = Buffer.alloc(30);
        localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
        localHeader.writeUInt16LE(20, 4);         // Version needed
        localHeader.writeUInt16LE(0x0800, 6);     // UTF-8 filename flag
        localHeader.writeUInt16LE(8, 8);          // Compression: deflate
        localHeader.writeUInt16LE(0, 10);         // Mod time
        localHeader.writeUInt16LE(0x5421, 12);    // Mod date
        localHeader.writeUInt32LE(crc, 14);
        localHeader.writeUInt32LE(compressed.length, 18);
        localHeader.writeUInt32LE(rawBuffer.length, 22);
        localHeader.writeUInt16LE(nameBuf.length, 26);
        localHeader.writeUInt16LE(0, 28);

        localParts.push(localHeader, nameBuf, compressed);

        const centralHeader = Buffer.alloc(46);
        centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
        centralHeader.writeUInt16LE(20, 4);         // Version made by
        centralHeader.writeUInt16LE(20, 6);         // Version needed
        centralHeader.writeUInt16LE(0x0800, 8);     // UTF-8 flag
        centralHeader.writeUInt16LE(8, 10);         // Deflate
        centralHeader.writeUInt16LE(0, 12);
        centralHeader.writeUInt16LE(0x5421, 14);
        centralHeader.writeUInt32LE(crc, 16);
        centralHeader.writeUInt32LE(compressed.length, 20);
        centralHeader.writeUInt32LE(rawBuffer.length, 24);
        centralHeader.writeUInt16LE(nameBuf.length, 28);
        centralHeader.writeUInt16LE(0, 30);
        centralHeader.writeUInt16LE(0, 32);
        centralHeader.writeUInt16LE(0, 34);
        centralHeader.writeUInt16LE(0, 36);
        centralHeader.writeUInt32LE(0, 38);
        centralHeader.writeUInt32LE(offset, 42);

        centralParts.push(centralHeader, nameBuf);

        offset += localHeader.length + nameBuf.length + compressed.length;
        entryCount++;
    }

    const centralDirBuffer = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entryCount, 8);
    eocd.writeUInt16LE(entryCount, 10);
    eocd.writeUInt32LE(centralDirBuffer.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, centralDirBuffer, eocd]);
};


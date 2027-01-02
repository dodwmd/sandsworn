"""Connected pieces of the infantry soup and the rule that every piece touches or cuts another (no floating cloth, no floating part).

A piece is a set of triangles of one part that share corners. Two pieces are joined when their surfaces are at most `JOIN_GAP`
apart or cut each other (mesh gap, tess_infantry_mesh). Every piece must belong to the component that holds the hips, in the
rest pose and in every clip pose. A piece lying on the ground (the wreck's dropped rifle), and every piece joined to it, is supported by it.
"""

import numpy as np

import tess_infantry_mesh as mesh

JOIN_GAP = 0.002
GROUND_CONTACT = 0.003
KEY_DECIMALS = 4


def corner_keys(triangles):
    flat = np.round(triangles.reshape(-1, 3), KEY_DECIMALS)
    _, inverse = np.unique(flat, axis=0, return_inverse=True)
    return inverse.reshape(-1, 3)


def pieces_of(triangles):
    """Index arrays of the triangles of each piece of one part."""
    keys = corner_keys(triangles)
    parent = list(range(keys.max() + 1))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for tri in keys:
        for corner in tri[1:]:
            parent[find(corner)] = find(tri[0])
    groups = {}
    for index, tri in enumerate(keys):
        groups.setdefault(find(tri[0]), []).append(index)
    return [np.array(indices) for indices in groups.values()]


def all_pieces(soup):
    """[(part, piece index, triangles)] over the whole soup."""
    return [(name, number, triangles[indices]) for name, triangles in soup.items() for number, indices in enumerate(pieces_of(triangles))]


def joined(first, second):
    return mesh.bounds_gap(first, second) <= JOIN_GAP and mesh.gap(first, second) <= JOIN_GAP


def components(pieces):
    """Component index of every piece (union of joined pairs)."""
    label = list(range(len(pieces)))

    def find(a):
        while label[a] != a:
            label[a] = label[label[a]]
            a = label[a]
        return a

    for i in range(len(pieces)):
        for j in range(i + 1, len(pieces)):
            if find(i) != find(j) and joined(pieces[i][2], pieces[j][2]):
                label[find(j)] = find(i)
    return [find(i) for i in range(len(pieces))]


def nearest_gap(pieces, index):
    return min(mesh.gap(pieces[index][2], other[2]) for k, other in enumerate(pieces) if k != index)


def on_ground(triangles):
    return float(triangles[..., 2].min()) <= GROUND_CONTACT


def supported_components(pieces, found):
    hips = found[next(i for i, piece in enumerate(pieces) if piece[0] == "hips")]
    return {hips} | {found[i] for i, piece in enumerate(pieces) if on_ground(piece[2])}


def floating_problems(soup, label):
    pieces = all_pieces(soup)
    found = components(pieces)
    supported = supported_components(pieces, found)
    return [
        f"{label}: piece {number} of {name} ({len(triangles)} triangles) floats, {nearest_gap(pieces, i):.4f} from the nearest piece"
        for i, (name, number, triangles) in enumerate(pieces)
        if found[i] not in supported
    ]

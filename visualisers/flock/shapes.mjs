// The shapes birds can be. Each points along z, with y up, and is about 1 unit long.
//
// corners: every three make a triangle, each corner being [x, y, z].
// swing: how a corner moves as the bird beats its wings or tail: [how far sideways, how far up, how late in the beat, in radians].
// Being later further along makes a bend travel along the body or wing. Without swing, the shape is stiff.
// beatsPerUnit: beats for each unit of distance flown, so faster birds beat faster. At the usual speed they fly 12 units a second.
// lift: stronger keeps birds more level in turns

const NOSE = 0.6; // How far forward the dart and fish reach

function dart() {
    const nose = [0, 0, NOSE];
    const tail = [0, -0.06, -0.3];
    const left = [-0.36, 0.1, -0.45];
    const right = [0.36, 0.1, -0.45];
    return [nose, left, tail, nose, tail, right];
}

// A body with four sides, coming to a point at each end
function body(nose, top, bottom, left, right, end) {
    return [
        nose, top, right, nose, left, top, nose, right, bottom, nose, bottom, left,
        end, right, top, end, top, left, end, bottom, right, end, left, bottom,
    ];
}

function fish() {
    const tailStart = [0, 0, -0.28];
    const tailNotch = [0, 0, -0.5];
    return [
        ...body([0, 0, NOSE], [0, 0.2, 0.15], [0, -0.18, 0.15], [-0.09, 0, 0.2], [0.09, 0, 0.2], [0, 0, -0.35]),
        tailStart, [0, 0.2, -0.65], tailNotch,
        tailStart, tailNotch, [0, -0.2, -0.65],
        [0, 0.19, 0.17], [0, 0.3, -0.08], [0, 0.09, -0.1], // The fin on its back
    ];
}

function swallow() {
    const front = [0, 0.02, 0.25]; // Where the wings join the body
    const back = [0, 0.02, -0.05];
    const tailStart = [0, 0, -0.25];
    const tailNotch = [0, 0, -0.42];
    const wingAndTail = side => {
        const bend = [0.32 * side, 0.03, 0.12];
        return [front, bend, back, bend, [0.7 * side, 0, -0.3], back, tailStart, [0.16 * side, 0, -0.65], tailNotch];
    };
    return [
        ...body([0, 0, 0.5], [0, 0.07, 0.1], [0, -0.07, 0.1], [-0.07, 0, 0.1], [0.07, 0, 0.1], [0, 0, -0.35]),
        ...wingAndTail(-1), ...wingAndTail(1),
    ];
}

// Swishes sideways, hardly at all at the nose and most at the tail
function swish([, , z]) {
    const back = (NOSE - z) / 1.2;
    return [0.3 * back ** 2, 0, -4 * z];
}

// Flaps up and down, most at the wing tips. The body stays still
function flap([x]) {
    const out = Math.abs(x);
    return [0, 0.9 * Math.max(out - 0.1, 0), 2 * out];
}

export const SHAPES = {
    dart: { corners: dart(), swing: () => [0, 0, 0], beatsPerUnit: 0, lift: 14 },
    fish: { corners: fish(), swing: swish, beatsPerUnit: 0.12, lift: 60 }, // Fish look wrong lying on their sides
    swallow: { corners: swallow(), swing: flap, beatsPerUnit: 0.1, lift: 14 },
};

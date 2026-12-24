// The types a setting can have
const types = {
    slider: require('./slider'),
    hue: require('./hue'),
    notches: require('./notches'),
    toggle: require('./toggle'),
    choice: require('./choice'),
    action: require('./action'),
    buttons: require('./buttons'),
    dots: require('./dots'),
    gradient: require('./gradient'),
    song: require('./song'),
    mapping: require('./mapping'),
};

function createControl(setting, onChange) {
    const Type = types[setting.type];
    if (!Type) {
        throw new Error(`Setting "${setting.key}" has an unknown type "${setting.type}". Use one of: ${Object.keys(types).join(', ')}`);
    }
    return new Type(setting, onChange);
}

module.exports = { createControl };

// Visit Acorn syntax in source order while retaining each node's context.
function childrenOf(node) {
    return Object.entries(node).flatMap(([key, value]) => (Array.isArray(value) ? value : [value])
        .filter((child) => child !== null && typeof child === "object" && typeof child.type === "string")
        .map((child) => [key, child]));
}

export function* syntaxEntries(node, parent = null, key = null) {
    yield { node, parent, key };

    for (const [childKey, child] of childrenOf(node)) {
        yield* syntaxEntries(child, node, childKey);
    }
}

export function staticString(node) {
    if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
        return node.quasis[0].value.cooked;
    }

    return node.type === "Literal" && typeof node.value === "string" ? node.value : null;
}

export function memberName(node) {
    if (node.type !== "MemberExpression") {
        return null;
    }

    return node.computed ? staticString(node.property) : node.property.name;
}

export function isIdentifierValue({ node, parent, key }) {
    return node.type === "Identifier" &&
        !(parent?.type === "MemberExpression" && key === "property" && !parent.computed) &&
        !(parent?.type === "Property" && key === "key" && !parent.computed);
}

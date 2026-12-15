export function infoPageFormatter(reqData = {}) {
    const body = reqData.body || reqData || {};

    return {
        title: body.title,
        slug: body.slug,
        content: body.content,
        isPublished: body.isPublished,
    };
}

export function updateInfoPageFormatter(reqData = {}) {
    const body = reqData.body || reqData || {};
    const data = {};

    if (body.title !== undefined) data.title = body.title;
    if (body.slug !== undefined) data.slug = body.slug;
    if (body.content !== undefined) data.content = body.content;
    if (body.isPublished !== undefined) data.isPublished = body.isPublished;

    return data;
}

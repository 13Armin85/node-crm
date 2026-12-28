const { readScope } = require('../../services/recordAccess');
const { isAdmin } = require('../../services/userRoles');
const multer = require('multer');
const Document = require('../../model/schema/document');
const User = require('../../model/schema/user');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { serialize } = require('../../services/documentMutationQueue');

const uploadRoot = path.resolve(__dirname, '../../uploads/document');
const { createUpload, validateUploads, withinRoot, fileResponseHeaders } = require('../../services/secureFiles');
const upload = createUpload({ directory: uploadRoot });
const validateUploadedDocuments = validateUploads(uploadRoot);
const validId = require('../../services/estateValidation').objectId;
const categories = new Set(['GENERAL', 'PROPERTIES', 'RESIDENCES', 'LEADS', 'OPPORTUNITIES', 'PARTNER_CUSTOMERS', 'CONTACTS', 'INVOICES', 'QUOTES', 'TASKS', 'MEETINGS', 'CALLS', 'EMAILS']);
const categoryForEntity = {
    Property: 'PROPERTIES', Residence: 'RESIDENCES', Lead: 'LEADS', Opportunity: 'OPPORTUNITIES',
    PartnerCustomer: 'PARTNER_CUSTOMERS', Contact: 'CONTACTS',
    Task: 'TASKS', Meeting: 'MEETINGS', Call: 'CALLS', Email: 'EMAILS', Invoice: 'INVOICES', Quote: 'QUOTES',
};

const actorScope = async (req) => {
    const actor = req.actor || await User.findOne({ _id: req.user.userId, deleted: false });
    if (!actor) return null;
    return { actor, query: req.method === 'GET' ? readScope(req, actor, 'Documents') : isAdmin(actor) ? {} : { createBy: actor._id } };
};

const index = async (req, res) => {
    try {
        const access = await actorScope(req);
        if (!access) return res.status(401).json({ message: 'Authentication failed' });
        req.actor = access.actor;
        const query = { ...access.query, deleted: false };
        if (req.query.parentFolder === 'root') query.parentFolder = null;
        else if (req.query.parentFolder && validId(req.query.parentFolder)) query.parentFolder = req.query.parentFolder;
        const folders = await Document.find(query).populate('createBy', 'firstName lastName username').sort({ folderName: 1 }).lean();
        const entityType = req.query.entityType;
        const entityId = req.query.entityId;
        const category = categories.has(req.query.category) ? req.query.category : null;
        const readable = folders.flatMap(folder => require('../../services/recordSharing').readableDocumentFiles(req, folder));
        const hydrated = await require('../../services/documentRelations').hydrateDocumentRelations(req, readable);
        const byId = new Map(hydrated.map(file => [String(file._id), file]));
        const result = folders.map((folder) => {
            let files = require('../../services/recordSharing').readableDocumentFiles(req, folder).map((item) => {
                item = byId.get(String(item._id)) || item;
                if (item.entityType) return item;
                const primary = item.relatedRecords?.[0];
                if (primary) return { ...item, entityType: primary.entityType, entityId: primary.entityId };
                return item;
            });
            if (entityType || entityId) files = files.filter(item => [item, ...(item.relatedRecords || [])].some(record =>
                (!entityType || record.entityType === entityType) && (!entityId || String(record.entityId) === String(entityId))));
            if (category) files = files.filter((item) => (item.category || categoryForEntity[item.entityType] || 'GENERAL') === category
                || item.relatedRecords?.some(record => categoryForEntity[record.entityType] === category));
            files = files.map(({ path: ignoredPath, ...item }) => item);
            return {
                ...folder,
                file: files,
                parentFolder: !require('../../services/moduleVisibility').canView(req.actor, 'Documents') && !require('../../services/recordSharing').isOwnDocument(folder, req.actor) && !require('../../services/recordSharing').idsFor(req, 'Documents').some(id => String(id) === String(folder.parentFolder)) ? null : folder.parentFolder,
                createByName: [folder.createBy?.firstName, folder.createBy?.lastName].filter(Boolean).join(' ') || folder.createBy?.username,
                files,
            };
        }).filter((folder) => (!entityType && !category) || folder.files.length);
        res.status(200).json(result);
    } catch (error) {
        res.status(500).json({ message: 'Failed to load documents', error: error.message });
    }
};

const createFolder = serialize(async (req, res) => {
    try {
        const access = await actorScope(req);
        const folderName = String(req.body.folderName || '').trim();
        if (!access) return res.status(401).json({ message: 'Authentication failed' });
        if (!folderName) return res.status(400).json({ message: 'Folder name is required' });
        const parentFolder = req.body.parentFolder && validId(req.body.parentFolder) ? req.body.parentFolder : null;
        if (parentFolder && !await Document.exists({ _id: parentFolder, ...access.query, deleted: false })) return res.status(404).json({ message: 'Parent folder not found' });
        const existing = await Document.findOne({ createBy: access.actor._id, parentFolder, folderName, deleted: false });
        if (existing) return res.status(200).json(existing);
        const folder = await Document.create({ folderName, parentFolder, createBy: access.actor._id, file: [], isRoot: false });
        res.status(201).json(folder);
    } catch (error) {
        res.status(400).json({ message: 'Failed to create folder', error: error.message });
    }
});

const entityFields = (body) => {
    const aliases = {
        Contact: body.linkContact,
        Lead: body.linkLead,
        Property: body.linkProperty,
        Opportunity: body.linkOpportunity,
        PartnerCustomer: body.linkPartnerCustomer,
    };
    let entityType = body.entityType || Object.keys(aliases).find((key) => aliases[key]);
    let entityId = body.entityId || aliases[entityType];
    if (!Object.hasOwn(categoryForEntity, entityType) || !validId(entityId)) {
        entityType = null;
        entityId = null;
    }
    const result = { entityType, entityId };
    if (entityType === 'Contact') result.linkContact = entityId;
    if (entityType === 'Lead') result.linkLead = entityId;
    if (entityType === 'Property') result.linkProperty = entityId;
    if (entityType === 'Opportunity') result.linkOpportunity = entityId;
    if (entityType === 'PartnerCustomer') result.linkPartnerCustomer = entityId;
    return result;
};

const file = serialize(async (req, res) => {
    try {
        const access = await actorScope(req);
        if (!access) return res.status(401).json({ message: 'Authentication failed' });
        if (!req.files?.length) return res.status(400).json({ message: 'Select at least one file' });
        let folder;
        if (req.body.folderId && validId(req.body.folderId)) {
            folder = await Document.findOne({ _id: req.body.folderId, ...access.query, deleted: false });
        } else if (typeof req.body.folderName === 'string' && req.body.folderName.trim()) {
            folder = await Document.findOneAndUpdate({ createBy: access.actor._id, parentFolder: null,
                folderName: req.body.folderName.trim(), deleted: false, isRoot: false },
            { $setOnInsert: { file: [] } }, { upsert: true, new: true, runValidators: true });
        } else {
            folder = await Document.findOne({ createBy: access.actor._id, isRoot: true, deleted: false });
            if (!folder) folder = new Document({ folderName: '__ROOT__', isRoot: true, createBy: access.actor._id, parentFolder: null, file: [] });
        }
        if (!folder) return res.status(404).json({ message: 'Folder not found or access denied' });
        req.actor = access.actor;
        const relation = await require('../../services/documentRelations').documentRelations(req, entityFields(req.body));
        const category = categories.has(req.body.category)
            ? req.body.category
            : (categoryForEntity[relation.entityType] || 'GENERAL');
        const customFields = typeof req.body.customFields === 'string'
            ? JSON.parse(req.body.customFields || '{}') : req.body.customFields || {};
        require('../../middelwares/requestSecurity').assertSafeInput(customFields);
        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const files = req.files.map((item) => ({
            fileName: req.body.filename || path.basename(item.originalname),
            path: item.path,
            img: `${baseUrl}/api/document/images/${item.filename}`,
            contentHash: item.contentHash,
            mimeType: item.mimetype,
            size: item.size,
            createOn: new Date(),
            customFields,
            category,
            ...relation,
        }));
        folder.file.push(...files);
        folder.updatedDate = new Date();
        await folder.save();
        res.status(200).json({ message: 'Files uploaded successfully', folder });
    } catch (error) {
        if (error.code === 'duplicate' || error.code === 11000) return res.status(409).json({ code: 'duplicate', field: 'files' });
        res.status(error.status || 400).json({ code: error.code || 'invalid', message: 'Failed to upload files', error: error.message });
    }
});

const compatibilityUpload = (entityType) => async (req, res) => {
    req.body.entityType = entityType;
    req.body.entityId = entityType === 'Contact' ? req.body.linkContact : req.body.linkLead;
    return file(req, res);
};

const findFile = async (req, id) => {
    if (!validId(id)) return null;
    const access = await actorScope(req);
    if (!access) return null;
    const folder = await Document.findOne({ 'file._id': id, ...access.query, deleted: false });
    const found = folder?.file.id(id);
    if (found && req.method === 'GET' && !require('../../services/recordSharing').readableDocumentFiles(req, folder).some(file => String(file._id) === String(id))) return null;
    return found ? { folder, found } : null;
};

const downloadFile = async (req, res) => {
    try {
        const result = await findFile(req, req.params.id);
        if (!result || result.found.deleted) return res.status(404).json({ message: 'File not found' });
        const safePath = withinRoot(uploadRoot, result.found.path) || withinRoot(path.resolve(__dirname, '../../uploads/images'), result.found.path)
            || (result.found.sourceFileId && withinRoot(path.resolve(__dirname, '../../uploads/estate'), result.found.path));
        if (!safePath) return res.status(404).json({ message: 'File not found' });
        fileResponseHeaders(res, safePath);
        res.download(safePath, path.basename(result.found.fileName));
    } catch (error) {
        res.status(500).json({ message: 'Failed to download file', error: error.message });
    }
};

const previewFile = async (req, res) => {
    try {
        const access = await actorScope(req);
        if (!access) return res.status(401).json({ message: 'Authentication failed' });
        const filename = req.params.filename;
        if (filename !== path.basename(filename)) return res.status(400).json({ message: 'Invalid file' });
        const escaped = filename.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&');
        const folder = await Document.findOne({ ...access.query, deleted: false,
            file: { $elemMatch: { img: { $regex: '/' + escaped + '$' }, deleted: false } },
        });
        if (!folder || !require('../../services/recordSharing').readableDocumentFiles(req, folder).some(file => path.basename(file.img || '') === filename)) return res.status(404).json({ message: 'File not found' });
        fileResponseHeaders(res, filename, true);
        res.sendFile(path.join(uploadRoot, filename));
    } catch (error) {
        res.status(500).json({ message: 'Failed to preview file' });
    }
};

const deleteFile = serialize(async (req, res) => {
    try {
        const result = await findFile(req, req.params.id);
        if (!result || result.found.deleted) return res.status(404).json({ message: 'File not found' });
        await require('../../services/recordAttachments').detachRecordAttachments(result.found);
        result.found.deleted = true;
        result.folder.updatedDate = new Date();
        await result.folder.save();
        res.status(200).json({ message: 'File deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to delete file', error: error.message });
    }
});

const deleteFolder = serialize(async (req, res) => {
    if (!validId(req.params.id)) return res.status(400).json({ code: 'invalid' });
    const access = await actorScope(req);
    if (!access) return res.status(401).json({ code: 'unauthorized' });
    const folder = await Document.findOne({ _id: req.params.id, ...access.query, deleted: false, isRoot: { $ne: true } }).lean();
    if (!folder) return res.status(404).json({ code: 'notFound' });
    const ids = [folder._id], visited = new Set([String(folder._id)]);
    let parents = [folder._id];
    while (parents.length) {
        const children = await Document.find({ createBy: folder.createBy, deleted: false, isRoot: { $ne: true }, parentFolder: { $in: parents } }).select('_id').lean();
        parents = children.filter(item => !visited.has(String(item._id))).map(item => item._id);
        for (const id of parents) { visited.add(String(id)); ids.push(id); }
    }
    // Files stay in their original containers. All read/download/share paths
    // already exclude deleted containers, including independently shared files.
    const removedFolders = await Document.find({ _id: { $in: ids }, createBy: folder.createBy, deleted: false }).lean();
    for (const removedFolder of removedFolders) for (const file of removedFolder.file || []) if (!file.deleted) await require('../../services/recordAttachments').detachRecordAttachments(file);
    const result = await Document.updateMany({ _id: { $in: ids }, createBy: folder.createBy, deleted: false, isRoot: { $ne: true } },
        { $set: { deleted: true, updatedDate: new Date() } });
    res.json({ message: 'Folder deleted successfully', deletedFolders: result.modifiedCount });
});

const linkDocument = async (req, res) => {
    try {
        const result = await findFile(req, req.params.id);
        if (!result) return res.status(404).json({ message: 'File not found' });
        const access = await actorScope(req);
        if (!access) return res.status(401).json({ message: 'Authentication failed' });
        req.actor = access.actor;
        const relation = await require('../../services/documentRelations').documentRelations(req, entityFields(req.body));
        if (!relation.entityId) return res.status(400).json({ message: 'Select a valid record' });
        ['linkContact', 'linkLead', 'linkProperty', 'linkOpportunity', 'linkPartnerCustomer'].forEach((key) => { result.found[key] = null; });
        Object.assign(result.found, relation);
        result.found.category = categoryForEntity[relation.entityType] || result.found.category || 'GENERAL';
        await result.folder.save();
        res.status(200).json({ message: 'Document linked successfully' });
    } catch (error) {
        res.status(error.status || 400).json({ code: error.code || 'invalid', message: 'Failed to link document', error: error.message });
    }
};

module.exports = {
    upload, validateUploads: validateUploadedDocuments, index, createFolder, file, downloadFile, previewFile, deleteFile, deleteFolder, LinkDocument: linkDocument,
    addDocumentContact: compatibilityUpload('Contact'), addDocumentLead: compatibilityUpload('Lead'),
};

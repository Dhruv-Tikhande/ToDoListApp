import mongoose from 'mongoose';
import Tag from '../models/Tag.js';
import Task from '../models/Task.js';

const VALID_COLORS = ['indigo', 'emerald', 'amber', 'rose', 'sky', 'violet', 'slate'];

const serializeTag = (tag) => ({
  id: tag._id,
  name: tag.name,
  color: tag.color,
  createdAt: tag.createdAt,
});

export const getTags = async (req, res, next) => {
  try {
    const tags = await Tag.find({ user: req.user._id }).sort({ nameNormalized: 1 });
    return res.status(200).json({ tags: tags.map(serializeTag) });
  } catch (error) {
    return next(error);
  }
};

export const createTag = async (req, res, next) => {
  try {
    const { name, color = 'indigo' } = req.body;
    if (!name?.trim()) {
      return res.status(400).json({ message: 'Tag name is required' });
    }

    const trimmed = name.trim();
    const nameNormalized = trimmed.toLowerCase();
    const safeColor = VALID_COLORS.includes(color) ? color : 'indigo';

    const existing = await Tag.findOne({ user: req.user._id, nameNormalized });
    if (existing) {
      return res.status(409).json({ message: 'You already have a tag with this name' });
    }

    const tag = await Tag.create({
      user: req.user._id,
      name: trimmed,
      nameNormalized,
      color: safeColor,
    });

    return res.status(201).json({ message: 'Tag created successfully', tag: serializeTag(tag) });
  } catch (error) {
    return next(error);
  }
};

export const updateTag = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid tag ID format' });
    }

    const tag = await Tag.findOne({ _id: req.params.id, user: req.user._id });
    if (!tag) {
      return res.status(404).json({ message: 'Tag not found' });
    }

    const { name, color } = req.body;
    if (name !== undefined) {
      if (!name?.trim()) {
        return res.status(400).json({ message: 'Tag name cannot be empty' });
      }
      const trimmed = name.trim();
      const nameNormalized = trimmed.toLowerCase();
      const dup = await Tag.findOne({
        user: req.user._id,
        nameNormalized,
        _id: { $ne: tag._id },
      });
      if (dup) {
        return res.status(409).json({ message: 'You already have a tag with this name' });
      }
      tag.name = trimmed;
      tag.nameNormalized = nameNormalized;
    }

    if (color !== undefined && VALID_COLORS.includes(color)) {
      tag.color = color;
    }

    await tag.save();
    return res.status(200).json({ message: 'Tag updated successfully', tag: serializeTag(tag) });
  } catch (error) {
    return next(error);
  }
};

export const deleteTag = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid tag ID format' });
    }

    const tag = await Tag.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!tag) {
      return res.status(404).json({ message: 'Tag not found' });
    }

    await Task.updateMany(
      { user: req.user._id, tags: tag._id },
      { $pull: { tags: tag._id } }
    );

    return res.status(200).json({ message: 'Tag deleted successfully' });
  } catch (error) {
    return next(error);
  }
};

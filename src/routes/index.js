const express = require("express");
const mongoose = require("mongoose");

const router = express.Router();

// GET /api/health - quick check that the server and database are up
router.get("/health", (req, res) => {
  res.json({
    status: "ok",
    database:
      mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    time: new Date().toISOString(),
  });
});

router.use("/settings", require("./settingsRoutes"));
router.use("/dashboard", require("./dashboardRoutes"));
router.use("/companies", require("./companiesRoutes"));
router.use("/verifications", require("./verificationsRoutes"));
// GET /api/leads?limit=500&skip=0 -> { leads: [...], hasMore }
router.get("/leads", async (req, res, next) => {
  try {
    const { Lead } = require("../models");
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 500, 1),
      500,
    );
    const skip = Math.max(parseInt(req.query.skip, 10) || 0, 0);

    const rows = await Lead.aggregate([
      {
        $addFields: {
          _score: {
            $add: [
              {
                $cond: [
                  { $gt: [{ $strLenCP: { $ifNull: ["$email", ""] } }, 0] },
                  2,
                  0,
                ],
              },
              {
                $cond: [
                  { $gt: [{ $strLenCP: { $ifNull: ["$phone", ""] } }, 0] },
                  1,
                  0,
                ],
              },
            ],
          },
        },
      },
      { $sort: { _score: -1, collectedAt: -1 } },
      { $skip: skip },
      { $limit: limit + 1 },
    ]);

    const hasMore = rows.length > limit;
    const leads = rows.slice(0, limit).map(({ _id, __v, _score, ...rest }) => ({
      ...rest,
      id: String(_id),
    }));
    res.json({ leads, hasMore });
  } catch (err) {
    next(err);
  }
});
module.exports = router;

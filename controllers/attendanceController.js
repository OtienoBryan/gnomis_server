const db = require('../database/db');

// Adds attendance.shift (1 = Morning, 2 = Night) the first time it is needed
let shiftColumnReady = false;
const ensureShiftColumn = async () => {
  if (shiftColumnReady) return;
  const [cols] = await db.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance' AND COLUMN_NAME = 'shift'`
  );
  if (cols.length === 0) {
    await db.query('ALTER TABLE attendance ADD COLUMN shift TINYINT NULL');
  }
  shiftColumnReady = true;
};

const attendanceController = {
  // Get all attendance records for today
  getTodayAttendance: async (req, res) => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const [rows] = await db.query(
        `SELECT a.*, s.name, s.department FROM attendance a LEFT JOIN staff s ON a.staff_id = s.id WHERE a.date = ?`,
        [today]
      );
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: 'Failed to fetch attendance', error: error.message });
    }
  },

  // Employee check-in
  checkIn: async (req, res) => {
    const { staff_id } = req.body;
    if (!staff_id) return res.status(400).json({ message: 'Missing staff_id' });
    const today = new Date().toISOString().slice(0, 10);
    try {
      // Prevent double check-in
      const [existing] = await db.query('SELECT * FROM attendance WHERE staff_id = ? AND date = ?', [staff_id, today]);
      if (existing.length > 0 && existing[0].checkin_time) {
        return res.status(400).json({ message: 'Already checked in' });
      }
      const now = new Date();
      if (existing.length > 0) {
        await db.query('UPDATE attendance SET checkin_time = ? WHERE id = ?', [now, existing[0].id]);
      } else {
        await db.query('INSERT INTO attendance (staff_id, checkin_time, date) VALUES (?, ?, ?)', [staff_id, now, today]);
      }
      res.json({ message: 'Checked in' });
    } catch (error) {
      res.status(500).json({ message: 'Failed to check in', error: error.message });
    }
  },

  // Employee check-out
  checkOut: async (req, res) => {
    const { staff_id } = req.body;
    if (!staff_id) return res.status(400).json({ message: 'Missing staff_id' });
    const today = new Date().toISOString().slice(0, 10);
    try {
      const [existing] = await db.query('SELECT * FROM attendance WHERE staff_id = ? AND date = ?', [staff_id, today]);
      if (existing.length === 0 || !existing[0].checkin_time) {
        return res.status(400).json({ message: 'Not checked in yet' });
      }
      if (existing[0].checkout_time) {
        return res.status(400).json({ message: 'Already checked out' });
      }
      const now = new Date();
      await db.query('UPDATE attendance SET checkout_time = ? WHERE id = ?', [now, existing[0].id]);
      res.json({ message: 'Checked out' });
    } catch (error) {
      res.status(500).json({ message: 'Failed to check out', error: error.message });
    }
  },

  // Get all attendance records (for history page)
  getAllAttendance: async (req, res) => {
    try {
      const { date, staff_id, start_date, end_date } = req.query;
      let sql = `SELECT a.*, s.name, s.department, s.role, s.photo_url FROM attendance a LEFT JOIN staff s ON a.staff_id = s.id`;
      const params = [];
      const conditions = [];
      if (date) {
        conditions.push('a.date = ?');
        params.push(date);
      }
      if (start_date && end_date) {
        conditions.push('a.date BETWEEN ? AND ?');
        params.push(start_date, end_date);
      } else if (start_date) {
        conditions.push('a.date >= ?');
        params.push(start_date);
      } else if (end_date) {
        conditions.push('a.date <= ?');
        params.push(end_date);
      }
      if (staff_id) {
        conditions.push('a.staff_id = ?');
        params.push(staff_id);
      }
      if (conditions.length > 0) {
        sql += ' WHERE ' + conditions.join(' AND ');
      }
      sql += ' ORDER BY a.date DESC, a.checkin_time DESC';
      const [rows] = await db.query(sql, params);
      res.json(rows);
    } catch (error) {
      res.status(500).json({ message: 'Failed to fetch attendance history', error: error.message });
    }
  },

  // Update attendance record
  updateAttendance: async (req, res) => {
    try {
      const { id } = req.params;
      const { checkin_time, checkout_time, date } = req.body;

      // Validate required fields
      if (!date) {
        return res.status(400).json({ message: 'Date is required' });
      }

      // Check if record exists
      const [existing] = await db.query('SELECT * FROM attendance WHERE id = ?', [id]);
      if (existing.length === 0) {
        return res.status(404).json({ message: 'Attendance record not found' });
      }

      // Prepare update data
      const updateData = {
        date: date,
        checkin_time: checkin_time || null,
        checkout_time: checkout_time || null,
        updated_at: new Date()
      };

      // Update the record
      await db.query(
        'UPDATE attendance SET date = ?, checkin_time = ?, checkout_time = ?, updated_at = ? WHERE id = ?',
        [updateData.date, updateData.checkin_time, updateData.checkout_time, updateData.updated_at, id]
      );

      // Return updated record
      const [updated] = await db.query(
        'SELECT a.*, s.name, s.department, s.role, s.photo_url FROM attendance a LEFT JOIN staff s ON a.staff_id = s.id WHERE a.id = ?',
        [id]
      );

      res.json(updated[0]);
    } catch (error) {
      console.error('Error updating attendance record:', error);
      res.status(500).json({ message: 'Failed to update attendance record', error: error.message });
    }
  },

  // Create attendance record
  createAttendance: async (req, res) => {
    try {
      const { staff_id, date, checkin_time, checkout_time } = req.body;
      // Shift is only used for production staff: 1 = Morning, 2 = Night
      const shift = req.body.shift === undefined || req.body.shift === null || req.body.shift === '' ? null : Number(req.body.shift);
      if (shift !== null && ![1, 2].includes(shift)) {
        return res.status(400).json({ message: 'Shift must be 1 (Morning) or 2 (Night)' });
      }
      await ensureShiftColumn();

      // Validate required fields
      if (!staff_id || !date) {
        return res.status(400).json({ message: 'Staff ID and date are required' });
      }

      // Check if staff exists
      const [staff] = await db.query('SELECT id FROM staff WHERE id = ?', [staff_id]);
      if (staff.length === 0) {
        return res.status(404).json({ message: 'Staff member not found' });
      }

      // Create the record
      const [result] = await db.query(
        'INSERT INTO attendance (staff_id, date, checkin_time, checkout_time, shift, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [staff_id, date, checkin_time || null, checkout_time || null, shift, new Date(), new Date()]
      );

      // Return created record with staff information
      const [created] = await db.query(
        'SELECT a.*, s.name, s.department, s.role, s.photo_url FROM attendance a LEFT JOIN staff s ON a.staff_id = s.id WHERE a.id = ?',
        [result.insertId]
      );

      res.status(201).json(created[0]);
    } catch (error) {
      console.error('Error creating attendance record:', error);
      res.status(500).json({ message: 'Failed to create attendance record', error: error.message });
    }
  },

  // Get monthly record count for an employee
  getMonthlyRecordCount: async (req, res) => {
    try {
      const { staff_id, year, month } = req.query;

      if (!staff_id || !year || !month) {
        return res.status(400).json({ message: 'Staff ID, year, and month are required' });
      }

      const [result] = await db.query(
        'SELECT COUNT(*) as count FROM attendance WHERE staff_id = ? AND YEAR(date) = ? AND MONTH(date) = ?',
        [staff_id, year, month]
      );

      res.json({ count: result[0].count });
    } catch (error) {
      console.error('Error getting monthly record count:', error);
      res.status(500).json({ message: 'Failed to get monthly record count', error: error.message });
    }
  }
};

module.exports = attendanceController; 
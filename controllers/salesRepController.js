const db = require('../database/db');

// Default password (bcrypt hash) given to every newly added sales rep
const DEFAULT_SALES_REP_PASSWORD_HASH = '$2b$10$n0rsM50QpFHZTd0UT2fgOe0B8RzASVcI2U4lj8VYM3NWqP/q3Irxm';

const salesRepController = {
  // Get all sales representatives
  getAllSalesReps: async (req, res) => {
    try {
      const { status, country, leader_id, region } = req.query;
      
      const where = [];
      let params = [];
      
      if (status !== undefined) {
        where.push('s.status = ?');
        params.push(status);
      }
      
      if (country) {
        where.push('s.country = ?');
        params.push(country);
      }
      
      if (leader_id) {
        where.push('s.leader_id = ?');
        params.push(leader_id);
      }
      
      if (region) {
        where.push('s.region = ?');
        params.push(region);
      }
      
      const whereClause = where.length > 0 ? 'WHERE ' + where.join(' AND ') : '';
      
      const [reps] = await db.query(`
        SELECT s.id, s.name, s.email, s.phoneNumber as phone, s.status, s.route_id_update, s.role,
               r.name as route_name, s.createdAt as created_at, s.updatedAt as updated_at
        FROM SalesRep s
        LEFT JOIN routes r ON s.route_id_update = r.id
        ${whereClause}
        ORDER BY s.name ASC
      `, params);
      
      res.json({ success: true, data: reps });
    } catch (error) {
      console.error('Get sales reps error:', error);
      res.status(500).json({ success: false, message: 'Failed to fetch sales representatives', error: error.message });
    }
  },

  // Get sales representative by ID
  getSalesRep: async (req, res) => {
    try {
      const { id } = req.params;
      
      const [reps] = await db.query(`
        SELECT s.id, s.name, s.email, s.phoneNumber as phone, s.status, s.route_id_update, s.role,
               r.name as route_name, s.createdAt as created_at, s.updatedAt as updated_at
        FROM SalesRep s
        LEFT JOIN routes r ON s.route_id_update = r.id
        WHERE s.id = ?
      `, [id]);

      if (reps.length === 0) {
        return res.status(404).json({ success: false, message: 'Sales representative not found' });
      }
      
      res.json({ success: true, data: reps[0] });
    } catch (error) {
      console.error('Get sales rep error:', error);
      res.status(500).json({ success: false, message: 'Failed to fetch sales representative', error: error.message });
    }
  },

  // Create new sales representative
  createSalesRep: async (req, res) => {
    try {
      const { name, email, phone, status = 1 } = req.body;
      
      if (!name || !email) {
        return res.status(400).json({ 
          success: false, 
          message: 'Required fields missing: name, email' 
        });
      }
      
      // Check if email already exists
      const [existing] = await db.query('SELECT id FROM SalesRep WHERE email = ?', [email]);
      if (existing.length > 0) {
        return res.status(400).json({ 
          success: false, 
          message: 'Email already exists' 
        });
      }
      
      const [result] = await db.query(`
        INSERT INTO SalesRep (name, email, phoneNumber, status, password, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, NOW(), NOW())
      `, [name, email, phone, status, DEFAULT_SALES_REP_PASSWORD_HASH]);
      
      // Fetch the created sales rep
      const [newRep] = await db.query(`
        SELECT s.id, s.name, s.email, s.phoneNumber as phone, s.status, s.route_id_update, s.role,
               r.name as route_name, s.createdAt as created_at, s.updatedAt as updated_at
        FROM SalesRep s
        LEFT JOIN routes r ON s.route_id_update = r.id
        WHERE s.id = ?
      `, [result.insertId]);
      
      res.status(201).json({ 
        success: true, 
        message: 'Sales representative created successfully',
        data: newRep[0]
      });
    } catch (error) {
      console.error('Create sales rep error:', error);
      res.status(500).json({ success: false, message: 'Failed to create sales representative', error: error.message });
    }
  },

  // Update sales representative
  updateSalesRep: async (req, res) => {
    try {
      const { id } = req.params;
      const { name, email, phone, status } = req.body;
      
      // Build dynamic UPDATE query
      const updates = [];
      const values = [];
      
      if (name !== undefined) { updates.push('name = ?'); values.push(name); }
      if (email !== undefined) { updates.push('email = ?'); values.push(email); }
      if (phone !== undefined) { updates.push('phoneNumber = ?'); values.push(phone); }
      if (status !== undefined) { updates.push('status = ?'); values.push(status); }
      
      if (updates.length === 0) {
        return res.status(400).json({ success: false, message: 'No fields provided for update' });
      }
      
      updates.push('updatedAt = NOW()');
      values.push(id);
      
      await db.query(
        `UPDATE SalesRep SET ${updates.join(', ')} WHERE id = ?`,
        values
      );
      
      // Fetch the updated sales rep
      const [updatedRep] = await db.query(`
        SELECT s.id, s.name, s.email, s.phoneNumber as phone, s.status, s.route_id_update, s.role,
               r.name as route_name, s.createdAt as created_at, s.updatedAt as updated_at
        FROM SalesRep s
        LEFT JOIN routes r ON s.route_id_update = r.id
        WHERE s.id = ?
      `, [id]);
      
      res.json({ 
        success: true, 
        message: 'Sales representative updated successfully',
        data: updatedRep[0]
      });
    } catch (error) {
      console.error('Update sales rep error:', error);
      res.status(500).json({ success: false, message: 'Failed to update sales representative', error: error.message });
    }
  },

  // Delete sales representative
  deleteSalesRep: async (req, res) => {
    try {
      const { id } = req.params;
      
      const [result] = await db.query('DELETE FROM SalesRep WHERE id = ?', [id]);
      
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, message: 'Sales representative not found' });
      }
      
      res.json({ success: true, message: 'Sales representative deleted successfully' });
    } catch (error) {
      console.error('Delete sales rep error:', error);
      res.status(500).json({ success: false, message: 'Failed to delete sales representative', error: error.message });
    }
  }
};

module.exports = salesRepController;

import { scheduleActivityCover } from '@/lib/schedule-activity-cover';
import { withAuthorWorkWrite } from '@/lib/author-work-write';
import { authenticate } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { persistComfyImagesInValue } from '@/lib/persistRemoteImage';

export const dynamic = 'force-dynamic';

// Ensure course_data column exists
async function ensureCourseDataColumn() {
  try {
    const checkColumnQuery = `
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'courses' 
      AND column_name IN ('course_data', 'canvas_data', 'reading_materials_data')
    `;
    const result = await db.query(checkColumnQuery);
    
    const existingColumns = result.rows.map(row => row.column_name);
    
    if (!existingColumns.includes('course_data')) {
      console.log('Adding course_data column to courses table...');
      await db.query('ALTER TABLE courses ADD COLUMN IF NOT EXISTS course_data JSONB');
      console.log('course_data column added successfully');
    }
    
    if (!existingColumns.includes('canvas_data')) {
      console.log('Adding canvas_data column to courses table...');
      await db.query('ALTER TABLE courses ADD COLUMN IF NOT EXISTS canvas_data JSONB DEFAULT \'{}\'::jsonb');
      console.log('canvas_data column added successfully');
    }
    
    if (!existingColumns.includes('reading_materials_data')) {
      console.log('Adding reading_materials_data column to courses table...');
      await db.query('ALTER TABLE courses ADD COLUMN IF NOT EXISTS reading_materials_data JSONB DEFAULT \'{}\'::jsonb');
      console.log('reading_materials_data column added successfully');
    }
  } catch (error) {
    console.error('Error ensuring columns:', error);
  }
}

// Initialize column on startup
ensureCourseDataColumn();

function toJsonbValue(value: unknown) {
  if (value === null) return null;

  if (typeof value === 'string') {
    try {
      JSON.parse(value);
      return value;
    } catch {
      return JSON.stringify(value);
    }
  }

  return JSON.stringify(value);
}

// GET /api/courses/[id] - Get single course
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = authenticate(request).user;
    if (!user?.id) return NextResponse.json({ error: '请先登录。' }, { status: 401 });
    const { rows } = await db.query(
      'SELECT * FROM courses WHERE id = $1 AND user_id = $2',
      [params.id, user.id],
    );
    if (!rows.length) return NextResponse.json({ error: 'Course not found' }, { status: 404 });
    return NextResponse.json({ data: rows[0] }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Error fetching course:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// PUT /api/courses/[id] - Update course
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = authenticate(request).user;
    if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 });
    const { id } = params;
    const body = await request.json();

    const {
      title,
      description,
      ageGroup,
      unit,
      duration,
      theme,
      keywords,
      isPublic,
      status,
      courseData,
      canvasData,
      readingMaterialsData,
    } = body;

    const updateData: any = {
      updated_at: new Date().toISOString(),
    };

    if (typeof title !== 'undefined') updateData.title = title;
    if (typeof description !== 'undefined') updateData.description = description;
    if (typeof ageGroup !== 'undefined') updateData.age_group = ageGroup;
    if (typeof unit !== 'undefined') updateData.unit = unit;
    if (typeof duration !== 'undefined') updateData.duration = duration;
    if (typeof theme !== 'undefined') updateData.theme = theme;
    if (typeof keywords !== 'undefined') updateData.keywords = keywords;
    if (typeof isPublic !== 'undefined') updateData.is_public = isPublic;
    if (typeof status !== 'undefined') updateData.status = status;
    if (typeof courseData !== 'undefined') {
      const persistedCourseData = await persistComfyImagesInValue(courseData, 'course-images');
      updateData.course_data = toJsonbValue(persistedCourseData);
    }
    
    if (typeof canvasData !== 'undefined') {
      const persistedCanvasData = await persistComfyImagesInValue(canvasData, 'course-images');
      updateData.canvas_data = toJsonbValue(persistedCanvasData);
    }
    
    if (typeof readingMaterialsData !== 'undefined') {
      const persistedReadingMaterials = await persistComfyImagesInValue(
        readingMaterialsData,
        'course-material-images',
      );
      updateData.reading_materials_data = toJsonbValue(persistedReadingMaterials);
    }

    const columns = Object.keys(updateData);
    const values = Object.values(updateData);
    const setClause = columns.map((column, index) => `${column} = $${index + 1}`).join(', ');
    const result = await withAuthorWorkWrite(client => client.query(
      `UPDATE courses SET ${setClause} WHERE id = $${values.length + 1} AND user_id = $${values.length + 2} RETURNING *`,
      [...values, id, user.id],
    ));
    const data = result.rows[0];

    if (!data) {
      return NextResponse.json(
        { error: 'Course not found' },
        { status: 404 }
      );
    }

    scheduleActivityCover('courses', id, data.is_public && data.status === 'published' ? 'case' : 'work', user.id);
    return NextResponse.json({ data });
  } catch (error) {
    console.error('Error updating course:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// DELETE /api/courses/[id] - Delete course
export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = authenticate(request).user;
    if (!user?.id) return NextResponse.json({ error: '请先登录。' }, { status: 401 });
    const result = await withAuthorWorkWrite(client => client.query(
      'DELETE FROM courses WHERE id = $1 AND user_id = $2 RETURNING id', [params.id, user.id],
    ));
    if (!result.rowCount) return NextResponse.json({ error: 'Course not found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting course:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

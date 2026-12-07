import React, { useEffect, useState, useMemo } from 'react';
import { Helmet } from 'react-helmet-async';
import './Blog.css';

const Blog = () => {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('All');
  const [selectedPost, setSelectedPost] = useState(null);

  useEffect(() => {
    const fetchBlogs = async () => {
      try {
        const res = await fetch('/api/blogs');
        const data = await res.json();
        if (res.ok && Array.isArray(data)) {
          setPosts(data);
        }
      } catch (err) {
        console.error('Failed to load blogs:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchBlogs();
  }, []);

  const categories = useMemo(() => {
    const set = new Set(['All']);
    posts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [posts]);

  const visiblePosts = useMemo(
    () => (category === 'All' ? posts : posts.filter((p) => p.category === category)),
    [posts, category]
  );

  return (
    <div className="blog-page">
      <Helmet>
        <title>Engineering Blog | NexByte Core</title>
        <meta name="description" content="Technical articles, architecture notes, and AI engineering guides from NexByte Core." />
      </Helmet>

      <header className="blog-header">
        <span className="blog-badge">Engineering Notes</span>
        <h1>Insights & Architecture</h1>
        <p>Practical guides on building fast SaaS MVPs, AI workflows, and scalable web apps.</p>
      </header>

      <div className="blog-filters">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`blog-filter-btn ${category === cat ? 'active' : ''}`}
            onClick={() => setCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="blog-loading">Loading articles...</div>
      ) : (
        <div className="blog-grid">
          {visiblePosts.map((post) => (
            <article key={post._id} className="blog-card" onClick={() => setSelectedPost(post)}>
              <div className="blog-card-meta">
                <span className="blog-cat">{post.category || 'Engineering'}</span>
                <span>{post.readTime || '4 min read'}</span>
              </div>
              <h2>{post.title}</h2>
              <p>{post.excerpt}</p>
              <div className="blog-card-footer">
                <span>{post.author || 'NexByte Team'}</span>
                <span className="read-more">Read Article →</span>
              </div>
            </article>
          ))}
        </div>
      )}

      {selectedPost && (
        <div className="blog-modal-overlay" onClick={() => setSelectedPost(null)}>
          <div className="blog-modal" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="blog-modal-close" onClick={() => setSelectedPost(null)}>✕</button>
            <div className="blog-card-meta">
              <span className="blog-cat">{selectedPost.category}</span>
              <span>{selectedPost.readTime || '4 min read'}</span>
            </div>
            <h1>{selectedPost.title}</h1>
            <p className="blog-modal-author">
              By {selectedPost.author || 'NexByte Engineering Team'} •{' '}
              {selectedPost.createdAt ? new Date(selectedPost.createdAt).toLocaleDateString() : ''}
            </p>
            <div className="blog-modal-content">{selectedPost.content}</div>
            {Array.isArray(selectedPost.tags) && selectedPost.tags.length > 0 && (
              <div className="blog-tags">
                {selectedPost.tags.map((t, i) => (
                  <span key={i}>#{t}</span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Blog;

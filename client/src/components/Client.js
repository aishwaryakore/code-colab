import React from 'react';
import Avatar from 'react-avatar';

function Client({ username, color }) {

    return (
        <div className="d-flex align-items-center mb-3">
            <Avatar
                name={username.toString()}
                color={color}
                fgColor="#2e3440"
                size={50}
                round="14px"
                className="mr-3"
            />
            <span className='mx-2'>{username.toString()}</span>
        </div>
    );
}

export default Client;
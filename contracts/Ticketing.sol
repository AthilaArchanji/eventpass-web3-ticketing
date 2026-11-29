// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract EventTicket {
    address public immutable factory;
    address public immutable organizer;
    string public name;
    uint256 public ticketPrice;
    uint256 public maxTickets;
    uint256 public maxPerUser;
    uint256 public ticketsSold;
    bool public isPaused;

    mapping(address => uint256) public ticketsOwned;
    mapping(address => bool) public hasCheckedIn;

    event TicketBought(
        address indexed eventAddress,
        address indexed buyer,
        uint256 remainingTickets
    );
    event TicketValidated(address indexed eventAddress, address indexed attendee);

    modifier onlyOrganizerOrFactory() {
        require(
            msg.sender == organizer || msg.sender == factory,
            "Not organizer or factory"
        );
        _;
    }

    modifier whenNotPaused() {
        require(!isPaused, "Event is paused");
        _;
    }

    modifier hasAvailableTickets() {
        require(ticketsSold < maxTickets, "Event is sold out");
        _;
    }

    constructor(
        address _organizer,
        string memory _name,
        uint256 _ticketPrice,
        uint256 _maxTickets,
        uint256 _maxPerUser
    ) {
        require(_organizer != address(0), "Invalid organizer");
        require(bytes(_name).length > 0, "Name is required");
        require(_maxTickets > 0, "Capacity must be positive");
        require(_maxPerUser > 0, "User limit must be positive");

        factory = msg.sender;
        organizer = _organizer;
        name = _name;
        ticketPrice = _ticketPrice;
        maxTickets = _maxTickets;
        maxPerUser = _maxPerUser;
    }

    function buyTicket() external payable whenNotPaused hasAvailableTickets {
        require(msg.value == ticketPrice, "Incorrect ticket price");
        require(
            ticketsOwned[msg.sender] + 1 <= maxPerUser,
            "User ticket limit reached"
        );

        ticketsOwned[msg.sender] += 1;
        ticketsSold += 1;

        emit TicketBought(address(this), msg.sender, maxTickets - ticketsSold);
    }

    function validateTicket(address _attendee) external onlyOrganizerOrFactory {
        require(ticketsOwned[_attendee] > 0, "Attendee has no ticket");
        require(!hasCheckedIn[_attendee], "Ticket already checked in");

        hasCheckedIn[_attendee] = true;
        emit TicketValidated(address(this), _attendee);
    }

    function togglePause() external onlyOrganizerOrFactory {
        isPaused = !isPaused;
    }

    function getRemainingTickets() external view returns (uint256) {
        return maxTickets - ticketsSold;
    }
}

contract EventFactory {
    EventTicket[] public events;

    event EventCreated(
        address indexed eventAddress,
        string name,
        uint256 ticketPrice,
        uint256 maxTickets,
        address indexed organizer
    );

    function createEvent(
        string memory _name,
        uint256 _ticketPrice,
        uint256 _maxTickets,
        uint256 _maxPerUser
    ) external returns (address) {
        EventTicket newEvent = new EventTicket(
            msg.sender,
            _name,
            _ticketPrice,
            _maxTickets,
            _maxPerUser
        );
        events.push(newEvent);

        emit EventCreated(
            address(newEvent),
            _name,
            _ticketPrice,
            _maxTickets,
            msg.sender
        );

        return address(newEvent);
    }

    function checkAvailability(address _eventAddress) external view returns (uint256) {
        return EventTicket(_eventAddress).getRemainingTickets();
    }

    function validateTicketViaFactory(
        address _eventAddress,
        address _attendee
    ) external onlyEventOrganizer(_eventAddress) {
        EventTicket(_eventAddress).validateTicket(_attendee);
    }

    function toggleEventPauseViaFactory(
        address _eventAddress
    ) external onlyEventOrganizer(_eventAddress) {
        EventTicket(_eventAddress).togglePause();
    }

    function getAllEvents() external view returns (address[] memory) {
        address[] memory eventAddresses = new address[](events.length);
        for (uint256 i = 0; i < events.length; i++) {
            eventAddresses[i] = address(events[i]);
        }
        return eventAddresses;
    }

    modifier onlyEventOrganizer(address _eventAddress) {
        require(
            EventTicket(_eventAddress).organizer() == msg.sender,
            "Not event organizer"
        );
        _;
    }
}
